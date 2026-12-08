import { describe, expect, it } from 'vitest';
import { Keypair, SystemProgram } from '@solana/web3.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  buildFundMemo, buildSprayMemo, cleanName, envelopeKeypair, minShareRaw, nextFundedShare, parseFundMemo, parseSprayMemo, shareKeypair, shareSeed,
  sharePubkeys, splitAmounts, SPRAY_MAX_SHARES,
} from '@/lib/solana/spray';
import { planFundingTxs } from '@/lib/solana/spray-fund';
import { CU_LIMIT, CU_PRICE_MICROLAMPORTS, CU_SIM_LIMIT, RENT_EXEMPT_SYSTEM_MIN, SPRAY_SHARE_SOL_LAMPORTS, TX_SIZE_LIMIT } from '@/lib/solana/constants';
import { agrees } from '@/lib/solana/history-check';

const seed = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 0xff);

describe('spray share derivation', () => {
  it('share i = Keypair.fromSeed(sha256(seed ‖ u8 i))', () => {
    for (const i of [0, 1, 9]) {
      const buf = new Uint8Array([...seed, i]);
      expect(Buffer.from(shareSeed(seed, i))).toEqual(Buffer.from(sha256(buf)));
      expect(shareKeypair(seed, i).publicKey.toBase58()).toBe(Keypair.fromSeed(sha256(buf)).publicKey.toBase58());
    }
  });
  it('is deterministic, distinct per index, and distinct from the envelope key', () => {
    const a = sharePubkeys(seed, 10);
    expect(sharePubkeys(seed, 10)).toEqual(a);
    expect(new Set(a).size).toBe(10);
    expect(a).not.toContain(envelopeKeypair(seed).publicKey.toBase58());
    expect(envelopeKeypair(seed).publicKey.toBase58()).toBe(Keypair.fromSeed(seed).publicKey.toBase58());
  });
  it('another seed derives other shares', () => {
    const other = Uint8Array.from(seed, (b, i) => (i === 0 ? b ^ 1 : b));
    expect(sharePubkeys(other, 3).some((k) => sharePubkeys(seed, 3).includes(k))).toBe(false);
  });
  it('rejects bad seeds and indexes', () => {
    expect(() => shareSeed(new Uint8Array(31), 0)).toThrow();
    expect(() => shareSeed(seed, 256)).toThrow();
  });
});

describe('spray amounts', () => {
  const min = minShareRaw(1355.63); // ₦1,000
  it('₦1,000 minimum in USDC raw', () => { expect(min).toBe(737_665n); });
  it('equal split sums exactly', () => {
    const a = splitAmounts(36_000_001n, 10, 'equal', min);
    expect(a.reduce((s, x) => s + x, 0n)).toBe(36_000_001n);
    expect(a[0] - a[9]).toBeLessThanOrEqual(1n);
  });
  it('lucky split sums exactly and every share ≥ ₦1,000', () => {
    for (let r = 0; r < 50; r++) {
      const a = splitAmounts(36_880_000n, 10, 'lucky', min);
      expect(a.reduce((s, x) => s + x, 0n)).toBe(36_880_000n);
      for (const x of a) expect(x).toBeGreaterThanOrEqual(min);
    }
  });
  it('refuses a total below N × minimum', () => {
    expect(() => splitAmounts(min * 10n - 1n, 10, 'lucky', min)).toThrow();
  });
});

describe('spray memos', () => {
  const env = envelopeKeypair(seed).publicKey.toBase58();
  it('guest memo round-trips with a cleaned, 16-char name', () => {
    const m = buildSprayMemo(env, 3, 'Adaeze: the queen of the party!!');
    expect(parseSprayMemo(m)).toEqual({ envelope: env, index: 3, name: cleanName('Adaeze: the queen of the party!!') });
    expect(cleanName('Adaeze: the queen of the party!!').length).toBeLessThanOrEqual(16);
    expect(cleanName('Ade:x')).not.toContain(':');
  });
  it('funding memo round-trips', () => { expect(parseFundMemo(buildFundMemo(6, 10))).toEqual({ start: 6, n: 10 }); });
});

describe('spray funding tx size', () => {
  const sender = Keypair.generate().publicKey;
  const envelope = envelopeKeypair(seed).publicKey;
  for (const n of [2, 5, 8, SPRAY_MAX_SHARES]) {
    it(`${n} shares fit in ≤ 2 txs, each ≤ ${TX_SIZE_LIMIT} bytes, all shares covered in order`, () => {
      const shares = sharePubkeys(seed, n).map((pubkey) => ({ pubkey, usdcRaw: 3_688_000n }));
      const txs = planFundingTxs({ sender, envelope, shares, lamportsPerShare: SPRAY_SHARE_SOL_LAMPORTS, blockhash: Keypair.generate().publicKey.toBase58() });
      expect(txs.length).toBeLessThanOrEqual(2);
      expect(txs.reduce((s, t) => s + t.count, 0)).toBe(n);
      txs.forEach((t, k) => {
        expect(t.size).toBeLessThanOrEqual(TX_SIZE_LIMIT);
        expect(t.tx.message.header.numRequiredSignatures).toBe(1); // only the sender signs
        expect(t.start).toBe(k === 0 ? 0 : txs[k - 1].start + txs[k - 1].count);
        const keys = t.tx.message.staticAccountKeys.map((x) => x.toBase58());
        expect(keys).toContain(envelope.toBase58()); // every funding tx carries the envelope reference
      });
    });
  }
  it('envelope is a read-only non-signer on the SOL transfer', () => {
    const shares = sharePubkeys(seed, 2).map((pubkey) => ({ pubkey, usdcRaw: 1_000_000n }));
    const [t] = planFundingTxs({ sender, envelope, shares, lamportsPerShare: SPRAY_SHARE_SOL_LAMPORTS, blockhash: Keypair.generate().publicKey.toBase58() });
    const msg = t.tx.message;
    const i = msg.staticAccountKeys.findIndex((k) => k.equals(envelope));
    expect(msg.isAccountSigner(i)).toBe(false);
    expect(msg.isAccountWritable(i)).toBe(false);
    const sys = msg.staticAccountKeys.findIndex((k) => k.equals(SystemProgram.programId));
    expect(msg.compiledInstructions.some((ix) => ix.programIdIndex === sys && ix.accountKeyIndexes.includes(i))).toBe(true);
  });
});

describe('spray share SOL budget', () => {
  // Rent-exempt minimum = (bytes + 128) × per-byte rate; the 0-byte figure gives the rate.
  const rent = (bytes: number) => (bytes + 128) * (RENT_EXEMPT_SYSTEM_MIN / 128);
  const fee = 5_000 + Math.ceil((CU_LIMIT * CU_PRICE_MICROLAMPORTS) / 1e6);
  it('covers the costliest preset claim (PAXG: two 187-byte Token-2022 accounts + Lighthouse memory + fee) with room', () => {
    const peak = 2 * rent(187) + rent(8) + fee;
    expect(peak).toBe(3_902_280); // matches the 8 Dec 2026 mainnet simulation
    expect(SPRAY_SHARE_SOL_LAMPORTS - peak).toBeGreaterThanOrEqual(500_000);
  });

  it('still has room when a heavy route asks for the most compute a claim can', () => {
    const heavyFee = 5_000 + Math.ceil((CU_SIM_LIMIT * CU_PRICE_MICROLAMPORTS) / 1e6);
    const peak = 2 * rent(187) + rent(8) + heavyFee;
    expect(SPRAY_SHARE_SOL_LAMPORTS - peak).toBeGreaterThanOrEqual(500_000);
  });
});

describe('CoinGecko history band', () => {
  it('accepts a memo price inside the hourly range ± 2% and refuses one outside', () => {
    expect(agrees(262.4, { low: 260, high: 263 })).toBe(true);
    expect(agrees(256, { low: 260, high: 263 })).toBe(true);   // 1.5% under the low
    expect(agrees(250, { low: 260, high: 263 })).toBe(false);
    expect(agrees(270, { low: 260, high: 263 })).toBe(false);
  });
});

describe('spray lost race: the guest moves to the next funded share', () => {
  const list = [
    { index: 2, status: 'funded' }, { index: 0, status: 'funded' }, { index: 1, status: 'funded' }, { index: 3, status: 'caught' },
  ];
  it('first try: the lowest funded share', () => {
    expect(nextFundedShare(list, new Set())?.index).toBe(0);
  });
  it('share 0 came back EMPTY_GIFT (another guest caught it): next is share 1, then share 2', () => {
    expect(nextFundedShare(list, new Set([0]))?.index).toBe(1);
    expect(nextFundedShare(list, new Set([0, 1]))?.index).toBe(2);
  });
  it('caught, reclaimed and empty shares are never tried; none left → undefined (All caught)', () => {
    expect(nextFundedShare(list, new Set([0, 1, 2]))).toBeUndefined();
    expect(nextFundedShare([{ index: 0, status: 'reclaimed' }, { index: 1, status: 'empty' }], new Set())).toBeUndefined();
  });
});
