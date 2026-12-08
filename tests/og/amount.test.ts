import { beforeEach, describe, expect, it } from 'vitest';
import { cardAmount, clearCardAmountCache, giftCardNaira, isPubkey, nairaFromUsdc } from '@/app/api/og/_lib/amount';
import { GIFT_SOL_LAMPORTS } from '@/lib/solana/constants';

const PK = 'H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS';
const deps = (raw: bigint | Error, rate: number | Error = 1500, extra: Partial<{ timeoutMs: number; now: () => number; lamports: number }> = {}) => {
  let calls = 0;
  const lamports = extra.lamports ?? GIFT_SOL_LAMPORTS;
  return {
    get calls() { return calls; },
    gift: async () => { calls++; if (raw instanceof Error) throw raw; return { usdcRaw: raw, lamports }; },
    ngnPerUsd: async () => { if (rate instanceof Error) throw rate; return rate; },
    ...extra,
  };
};

describe('og card amount (from the chain, not the link)', () => {
  beforeEach(() => clearCardAmountCache());

  it('naira = real USDC × rate, floored', () => {
    expect(nairaFromUsdc(13_333_333n, 1500)).toBe(19_999);
    expect(nairaFromUsdc(0n, 1500)).toBeUndefined();
    expect(nairaFromUsdc(1_000_000n, 0)).toBeUndefined();
    expect(nairaFromUsdc(1_000_000n, Number.NaN)).toBeUndefined();
    expect(nairaFromUsdc(100n, 1500)).toBeUndefined(); // under ₦1
  });

  it('reads the key and caches briefly', async () => {
    let t = 0;
    const d = deps(20_000_000n, 1500, { now: () => t });
    expect(await cardAmount(PK, d)).toBe(30_000);
    t = 30_000;
    expect(await cardAmount(PK, d)).toBe(30_000);
    expect(d.calls).toBe(1);
    t = 61_000;
    await cardAmount(PK, d);
    expect(d.calls).toBe(2);
  });

  it('empty key, bad key, RPC failure, rate failure or a slow RPC → generic card', async () => {
    expect(await cardAmount(PK, deps(0n))).toBeUndefined();
    clearCardAmountCache();
    expect(await cardAmount('not-a-key', deps(5_000_000n))).toBeUndefined();
    expect(await cardAmount(undefined, deps(5_000_000n))).toBeUndefined();
    expect(await cardAmount(PK, deps(new Error('rpc 503')))).toBeUndefined();
    expect(await cardAmount(PK, deps(5_000_000n, new Error('cg down')))).toBeUndefined();
    const slow = {
      gift: () => new Promise<{ usdcRaw: bigint; lamports: number }>((r) => setTimeout(() => r({ usdcRaw: 5_000_000n, lamports: GIFT_SOL_LAMPORTS }), 200)),
      ngnPerUsd: async () => 1500, timeoutMs: 20,
    };
    expect(await cardAmount(PK, slow)).toBeUndefined();
  });

  it('a failure is not cached', async () => {
    expect(await cardAmount(PK, deps(new Error('rpc 503')))).toBeUndefined();
    expect(await cardAmount(PK, deps(2_000_000n, 1500))).toBe(3_000);
  });

  it('a wallet that is not a Dash gift gets the generic card, however much USDC it holds', async () => {
    // e.g. /g/1111…1111 (the System Program): lots of USDC in its dollar account, ~1 lamport of SOL.
    expect(await cardAmount('11111111111111111111111111111111', deps(9_000_000_000n, 1500, { lamports: 1 }))).toBeUndefined();
    expect(await cardAmount(PK, deps(5_000_000n, 1500, { lamports: 0 }))).toBeUndefined();
    clearCardAmountCache();
    expect(await cardAmount(PK, deps(5_000_000n, 1500, { lamports: 50_000_000 }))).toBeUndefined();
  });

  it('more than the largest Dash (plus 5% for the rate) → generic card', async () => {
    expect(giftCardNaira({ usdcRaw: 1_666_666_667n, lamports: GIFT_SOL_LAMPORTS }, 1500)).toBeUndefined(); // ₦2.5M
    expect(giftCardNaira({ usdcRaw: 1_380_000_000n, lamports: GIFT_SOL_LAMPORTS }, 1500)).toBe(2_070_000); // inside the 5%
    expect(giftCardNaira({ usdcRaw: 13_333_334n, lamports: GIFT_SOL_LAMPORTS }, 1500)).toBe(20_000);
  });

  it('a real gift keeps its amount across the allowed SOL range', () => {
    for (const lamports of [GIFT_SOL_LAMPORTS * 0.5, GIFT_SOL_LAMPORTS, GIFT_SOL_LAMPORTS * 1.5]) {
      expect(giftCardNaira({ usdcRaw: 20_000_000n, lamports }, 1500)).toBe(30_000);
    }
    expect(giftCardNaira({ usdcRaw: 20_000_000n, lamports: GIFT_SOL_LAMPORTS * 0.5 - 1 }, 1500)).toBeUndefined();
    expect(giftCardNaira({ usdcRaw: 20_000_000n, lamports: GIFT_SOL_LAMPORTS * 1.5 + 1 }, 1500)).toBeUndefined();
  });

  it('validates keys', () => {
    expect(isPubkey(PK)).toBe(true);
    expect(isPubkey('0OIl'.repeat(10))).toBe(false);
  });
});
