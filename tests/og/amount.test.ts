import { beforeEach, describe, expect, it } from 'vitest';
import { cardAmount, clearCardAmountCache, isPubkey, nairaFromUsdc } from '@/app/api/og/_lib/amount';

const PK = 'H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS';
const deps = (raw: bigint | Error, rate: number | Error = 1500, extra: Partial<{ timeoutMs: number; now: () => number }> = {}) => {
  let calls = 0;
  return {
    get calls() { return calls; },
    usdcRaw: async () => { calls++; if (raw instanceof Error) throw raw; return raw; },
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
    const slow = { usdcRaw: () => new Promise<bigint>((r) => setTimeout(() => r(5_000_000n), 200)), ngnPerUsd: async () => 1500, timeoutMs: 20 };
    expect(await cardAmount(PK, slow)).toBeUndefined();
  });

  it('a failure is not cached', async () => {
    expect(await cardAmount(PK, deps(new Error('rpc 503')))).toBeUndefined();
    expect(await cardAmount(PK, deps(2_000_000n, 1500))).toBe(3_000);
  });

  it('validates keys', () => {
    expect(isPubkey(PK)).toBe(true);
    expect(isPubkey('0OIl'.repeat(10))).toBe(false);
  });
});
