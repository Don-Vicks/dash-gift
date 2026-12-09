import { describe, expect, it, vi } from 'vitest';
import { Keypair, PublicKey, SystemProgram } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  buildFundMemo, buildSprayMemo, cleanName, envelopeKeypair, minShareRaw, nextFundedShare, parseFundMemo, pickFundedShare, parseSprayMemo, shareKeypair, shareSeed,
  seedShares, sharePubkeys, splitAmounts, SPRAY_COST_WORDS, SPRAY_COST_WORDS_USDC, SPRAY_MAX_SHARES, sprayStillFundedWords,
} from '@/lib/solana/spray';
import { planFundingTxs } from '@/lib/solana/spray-fund';
import { FUNDING_TX_READS, getSprayView, parseFundingTx } from '@/lib/solana/spray-state';
import { fakeSig, fakeTxResponse, fundingResponses, junkResponse, STUB_BLOCKHASH, stubSprayConnection, withSigs } from '@/lib/solana/spray-stub';
import { USDC } from '@/lib/solana/state';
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

describe('spray catch: a random funded share, so guests tapping together spread out', () => {
  const list = [
    { index: 2, status: 'funded' }, { index: 0, status: 'funded' }, { index: 1, status: 'funded' }, { index: 3, status: 'caught' },
  ];
  it('picks among the funded shares by rand, never a caught one', () => {
    expect(pickFundedShare(list, new Set(), () => 0)?.index).toBe(0);
    expect(pickFundedShare(list, new Set(), () => 0.5)?.index).toBe(1);
    expect(pickFundedShare(list, new Set(), () => 0.999999)?.index).toBe(2);
  });
  it('skips the shares already tried; none left → undefined', () => {
    expect(pickFundedShare(list, new Set([0, 1]), () => 0.9)?.index).toBe(2);
    expect(pickFundedShare(list, new Set([0, 1, 2]), () => 0.3)).toBeUndefined();
  });
  it('the default rand (crypto) lands on every funded share over many picks', () => {
    const hit = new Set<number>();
    for (let i = 0; i < 200; i++) hit.add(pickFundedShare(list, new Set())!.index);
    expect([...hit].sort()).toEqual([0, 1, 2]);
  });
});

describe('spray reader: forged funding', () => {
  const freshSeed = () => Keypair.generate().secretKey.slice(0, 32);
  const amounts = (n: number) => Array.from({ length: n }, (_, i) => 1_000_000n + BigInt(i) * 10_000n);
  const plan = (seedBytes: Uint8Array, n: number) => sharePubkeys(seedBytes, n).map((pubkey, i) => ({ pubkey, usdcRaw: amounts(n)[i] }));
  // Funded share accounts: lamports, and a USDC account holding the share's amount (u64 at byte 64).
  const funded = (shares: Array<{ pubkey: string; usdcRaw: bigint }>) => {
    const m = new Map<string, { lamports: number; data: Uint8Array }>();
    for (const s of shares) {
      const data = new Uint8Array(165);
      new DataView(data.buffer).setBigUint64(64, s.usdcRaw, true);
      m.set(s.pubkey, { lamports: SPRAY_SHARE_SOL_LAMPORTS, data });
      m.set(getAssociatedTokenAddressSync(USDC, new PublicKey(s.pubkey), true).toBase58(), { lamports: 2_039_280, data });
    }
    return m;
  };

  it('(a) a later 10-share funding tx from another wallet is ignored: the real shares and sender stand', async () => {
    const seedA = freshSeed();
    const envelope = envelopeKeypair(seedA).publicKey;
    const A = Keypair.generate().publicKey;
    const B = Keypair.generate().publicKey;
    const real = plan(seedA, 10);
    const forged = plan(freshSeed(), 10);
    const realRes = fundingResponses({ sender: A, envelope, shares: real, blockTime: 1_000 });
    expect(realRes.length).toBe(2);
    const conn = stubSprayConnection({ txs: withSigs([...realRes, ...fundingResponses({ sender: B, envelope, shares: forged, blockTime: 2_000 })]) });
    const view = await getSprayView(envelope.toBase58(), undefined, conn);
    expect(view.found).toBe(true);
    expect(view.n).toBe(10);
    expect(view.shares.length).toBe(10);
    expect(view.shares.map((s) => s.pubkey)).toEqual(real.map((s) => s.pubkey));
    expect(view.sender).toBe(A.toBase58());
    expect(view.fundingSigs).toEqual([fakeSig(0), fakeSig(1)]);
  });

  it('(b) a forged tx with a bigger share count does not grow a 3-share Spray', async () => {
    const seedA = freshSeed();
    const envelope = envelopeKeypair(seedA).publicKey;
    const real = plan(seedA, 3);
    const attacker = Keypair.generate().publicKey;
    // The attacker's memo says N = 10 and funds indexes 0-9 with its own keys.
    const forged = fundingResponses({ sender: attacker, envelope, shares: plan(freshSeed(), 10), blockTime: 2_000 });
    const conn = stubSprayConnection({ txs: withSigs([...fundingResponses({ sender: Keypair.generate().publicKey, envelope, shares: real, blockTime: 1_000 }), ...forged]) });
    const view = await getSprayView(envelope.toBase58(), undefined, conn);
    expect(view.n).toBe(3);
    expect(view.shares.map((s) => s.pubkey)).toEqual(real.map((s) => s.pubkey));
    expect(view.shares.reduce((t, s) => t + s.usdcRaw, 0n)).toBe(real.reduce((t, s) => t + s.usdcRaw, 0n));
  });

  it('(c) 150 newer junk txs naming the envelope do not hide the funding, and are never fetched', async () => {
    const seedA = freshSeed();
    const envelope = envelopeKeypair(seedA).publicKey;
    const real = plan(seedA, 3);
    const junkPayer = Keypair.generate().publicKey;
    const junk = Array.from({ length: 150 }, (_, k) => junkResponse({ payer: junkPayer, envelope, blockTime: 2_000 + k }));
    const txs = withSigs([...fundingResponses({ sender: Keypair.generate().publicKey, envelope, shares: real, blockTime: 1_000 }), ...junk]);
    const conn = stubSprayConnection({ txs, accounts: funded(real) });
    const view = await getSprayView(envelope.toBase58(), undefined, conn);
    expect(view.found).toBe(true);
    expect(view.n).toBe(3);
    expect(view.shares.every((s) => s.status === 'funded')).toBe(true);
    expect(conn.calls.getSignaturesForAddress).toBe(2); // two pages: 100, then 51
    expect(conn.calls.getTransaction).toEqual([fakeSig(0)]); // stops once all 3 shares are known
  });

  it('a busy address with no funding costs at most FUNDING_TX_READS tx fetches', async () => {
    const envelope = envelopeKeypair(freshSeed()).publicKey;
    const junkPayer = Keypair.generate().publicKey;
    const conn = stubSprayConnection({ txs: withSigs(Array.from({ length: 250 }, (_, k) => junkResponse({ payer: junkPayer, envelope, blockTime: 1_000 + k }))) });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const view = await getSprayView(envelope.toBase58(), 3, conn);
    warn.mockRestore();
    expect(view.found).toBe(false);
    expect(conn.calls.getSignaturesForAddress).toBe(2);
    expect(conn.calls.getTransaction.length).toBe(FUNDING_TX_READS);
  });

  it('(d) the same wallet with another share count, and an errored funding tx, are ignored', async () => {
    const seedA = freshSeed();
    const envelope = envelopeKeypair(seedA).publicKey;
    const A = Keypair.generate().publicKey;
    const real = plan(seedA, 3);
    const txs = withSigs([
      ...fundingResponses({ sender: A, envelope, shares: plan(freshSeed(), 4), blockTime: 900, err: { InstructionError: [0, 'Custom'] } }),
      ...fundingResponses({ sender: A, envelope, shares: real, blockTime: 1_000 }),
      ...fundingResponses({ sender: A, envelope, shares: plan(freshSeed(), 5), blockTime: 2_000 }),
    ]);
    const conn = stubSprayConnection({ txs });
    const view = await getSprayView(envelope.toBase58(), undefined, conn);
    expect(view.n).toBe(3);
    expect(view.sender).toBe(A.toBase58());
    expect(view.shares.map((s) => s.pubkey)).toEqual(real.map((s) => s.pubkey));
    expect(conn.calls.getTransaction).not.toContain(txs[0].sig); // errored signature dropped before any fetch
  });

  it('a funding memo whose shares run past N, or N above the maximum, is refused', () => {
    const envelope = envelopeKeypair(freshSeed()).publicKey;
    const sender = Keypair.generate().publicKey;
    const ok = fundingResponses({ sender, envelope, shares: plan(freshSeed(), 3), blockTime: 1 })[0];
    expect(parseFundingTx(ok)?.payer).toBe(sender.toBase58());
    const over = planFundingTxs({ sender, envelope, shares: plan(freshSeed(), 3), lamportsPerShare: 1, blockhash: STUB_BLOCKHASH })[0];
    // Rewrite the memo to `dash:spray-fund:1:3` (3 shares from index 1 run past index 2).
    const memoIx = over.tx.message.compiledInstructions.find((ix) => Buffer.from(ix.data).toString('utf8').startsWith('dash:spray-fund:'))!;
    memoIx.data = Buffer.from('dash:spray-fund:1:3', 'utf8');
    expect(parseFundingTx(fakeTxResponse(over.tx, { blockTime: 1 }))).toBeNull();
    memoIx.data = Buffer.from('dash:spray-fund:0:99', 'utf8');
    expect(parseFundingTx(fakeTxResponse(over.tx, { blockTime: 1 }))).toBeNull();
  });
});

describe('spray guest and TV: only the shares the seed derives', () => {
  it('drops a share whose key the seed does not make, and one at the wrong index', () => {
    const keys = sharePubkeys(seed, SPRAY_MAX_SHARES);
    const stranger = Keypair.generate().publicKey.toBase58();
    const list = [
      { index: 0, pubkey: keys[0] }, { index: 1, pubkey: stranger }, { index: 2, pubkey: keys[3] }, { index: 3, pubkey: keys[3] }, { index: 12, pubkey: stranger },
    ];
    expect(seedShares(keys, list).map((s) => s.index)).toEqual([0, 3]);
  });
});

describe('a claim that failed EMPTY_GIFT while the share is still funded', () => {
  const emptySim = { ok: false, code: 'EMPTY_GIFT' };
  it('share still holds USDC and SOL: plain words, not a lost race', () => {
    expect(sprayStillFundedWords(emptySim, { usdcRaw: 3_000_000n, lamports: 4_500_000 }, 'sol')).toBe(SPRAY_COST_WORDS);
    expect(sprayStillFundedWords(emptySim, { usdcRaw: 3_000_000n, lamports: 4_500_000 }, 'usdc')).toBe(SPRAY_COST_WORDS_USDC);
  });
  it('share really emptied (caught by someone else): stays EMPTY_GIFT, the guest moves on', () => {
    expect(sprayStillFundedWords(emptySim, { usdcRaw: 0n, lamports: 0 }, 'sol')).toBeNull();
    expect(sprayStillFundedWords(emptySim, { usdcRaw: 3_000_000n, lamports: 0 }, 'sol')).toBeNull();
    expect(sprayStillFundedWords(emptySim, { usdcRaw: 0n, lamports: 4_500_000 }, 'sol')).toBeNull();
  });
  it('only an EMPTY_GIFT failure is looked at', () => {
    const funded = { usdcRaw: 3_000_000n, lamports: 4_500_000 };
    expect(sprayStillFundedWords(undefined, funded, 'sol')).toBeNull();
    expect(sprayStillFundedWords({ ok: true }, funded, 'sol')).toBeNull();
    expect(sprayStillFundedWords({ ok: false, code: 'COMPUTE' }, funded, 'sol')).toBeNull();
  });
  it('the words never read as a lost race to the claim screen', () => {
    for (const w of [SPRAY_COST_WORDS, SPRAY_COST_WORDS_USDC]) expect(w).not.toMatch(/EMPTY_GIFT|already|claimed|empty/i);
  });
});
