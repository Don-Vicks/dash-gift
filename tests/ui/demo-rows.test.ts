import { describe, expect, it } from 'vitest';
import type { ClaimPlanResponse } from '@/lib/api-contract';
import { demoRows, floorMaths, promiseUnits } from '@/lib/client/demo-rows';
import { PRESETS } from '@/lib/solana/constants';

const usdc = PRESETS.find((p) => p.id === 'usdc')!;
const aaplx = PRESETS.find((p) => p.id === 'aaplx')!;
const sol = PRESETS.find((p) => p.id === 'sol')!;

const plan = (over: Partial<ClaimPlanResponse> = {}): ClaimPlanResponse => ({
  floorRaw: '5330208', floorUi: 0.05330208, floorNgn: 19_700,
  expectedOutRaw: '5400000', expectedOutUi: 0.054, expectedNgn: 20_000,
  route: 'Whirlpool', sizeBytes: 1100, memo: 'dash:v1:x', txBase64: '',
  priceUsd: 260, priceTs: 1_765_152_000, quoteExpiresAt: 0,
  sim: { ok: true, unitsConsumed: 200_000, receivedRaw: '5390000', receivedUi: 0.0539 },
  standIn: true, priceSource: 'coingecko',
  ...over,
});

const byLabel = (rows: ReturnType<typeof demoRows>, re: RegExp) => rows.find((r) => re.test(r.label))!;

describe('demo result rows', () => {
  it('stand-in mode never claims the gift emptied', () => {
    const rows = demoRows(aaplx, plan());
    const empties = byLabel(rows, /empties/);
    expect(empties.state).toBe('info');
    expect(empties.value).toBe('Skipped: practice gift, nothing to empty');
    expect(rows.some((r) => /0 left/.test(r.value))).toBe(false);
  });

  it('the token units behind the promise show the simulated amount, not the quote', () => {
    const units = promiseUnits(aaplx, plan());
    expect(units).toContain('0.0539');
    expect(units).toMatch(/AAPLx \(simulated\) ≥ .* floor$/);
    expect(units).not.toContain('0.054 ');
  });

  it('promise row reads in naira only, with no token words', () => {
    // 0.0539 simulated × (₦20,000 / 0.054) = ₦19,963 → ₦19,960; floor ₦19,700.
    const promise = byLabel(demoRows(aaplx, plan()), /Promise/);
    expect(promise.state).toBe('ok');
    expect(promise.value).toBe('₦19,960 ≥ ₦19,700');
  });

  it('no token or wallet words on any result row', () => {
    const cases = [demoRows(aaplx, plan()), demoRows(usdc, plan({ priceSource: 'fixture' })), demoRows(aaplx, plan({ sim: undefined })),
      demoRows(aaplx, plan({ sim: { ok: true, receivedRaw: '5330000', receivedUi: 0.0533 } }))];
    for (const rows of cases) for (const r of rows) expect(r.label + ' ' + r.value).not.toMatch(/USDC|SOL\b|AAPLx|stand-in|floor|Jupiter/);
  });

  it('Solana coin: a ₦20,000 gift reads about ₦20,000 received, not the stand-in wallet\'s whole balance', () => {
    // 0.2439 SOL simulated × (₦20,000 / 0.244) = ₦19,992 → ₦19,990; floor ₦19,700.
    const p = plan({
      floorRaw: '240340000', floorUi: 0.24034, floorNgn: 19_700, expectedOutRaw: '244000000', expectedOutUi: 0.244, expectedNgn: 20_000,
      sim: { ok: true, unitsConsumed: 250_000, receivedRaw: '243900000', receivedUi: 0.2439 },
    });
    const promise = byLabel(demoRows(sol, p), /Promise/);
    expect(promise.state).toBe('ok');
    expect(promise.value).toBe('₦19,990 ≥ ₦19,700');
    expect(promiseUnits(sol, p)).toBe('0.244 SOL (simulated) ≥ 0.24 SOL floor');
  });

  it('never shows the raw route name on the result rows', () => {
    const rows = demoRows(aaplx, plan({ route: 'GoonFi V2' }));
    expect(rows.some((r) => /GoonFi|Jupiter\)/.test(r.label + r.value))).toBe(false);
    expect(byLabel(rows, /Best price/)).toMatchObject({ state: 'ok', value: 'Found' });
    const u = demoRows(usdc, plan({ route: 'Direct transfer' }));
    expect(u.some((r) => /Direct transfer/.test(r.value))).toBe(false);
    expect(byLabel(u, /Swap/)).toMatchObject({ value: 'No swap needed' });
  });

  it('floor maths is written out only when it matches the plan floor', () => {
    // 14.2 ÷ 260 × 0.985 = 0.0537961538…; × (1 + 1e-6), rounded up to 8 decimals = 0.05379621
    const p = plan({ floorUi: 0.05379621, priceUsd: 260 });
    expect(floorMaths(aaplx, p, 14.2)).toBe('$14.20 ÷ $260 × (1 − 1.5%) = 0.05379621 AAPLx (plus one part in a million, then rounded up)');
    expect(floorMaths(aaplx, plan(), 14.2)).toBeNull(); // the fixture's floor doesn't come from 14.2 USDC: no invented sum
    expect(floorMaths(usdc, p, 14.2)).toBeNull();
    expect(floorMaths(aaplx, p, null)).toBeNull();
  });

  it('a route out of compute never reads as a failed promise', () => {
    const rows = demoRows(aaplx, plan({ standIn: false, sim: { ok: false, code: 'COMPUTE', unitsConsumed: 300_000 } }));
    const promise = byLabel(rows, /Promise/);
    expect(promise.state).toBe('info');
    expect(promise.value).toBe('Route too heavy, try another');
    expect(byLabel(rows, /empties/).state).toBe('info');
  });

  it('promise row fails when the simulated amount is under the floor', () => {
    const promise = byLabel(demoRows(aaplx, plan({ sim: { ok: true, receivedRaw: '5000000', receivedUi: 0.05 } })), /Promise/);
    expect(promise.state).toBe('no');
    expect(promise.value).toContain('<');
    expect(promise.value).not.toContain('≥');
  });

  it('a near miss never reads as a naira contradiction', () => {
    // 0.0533 simulated is under the 0.05330208 floor, but rounds to ₦19,740 against a ₦19,700 promise: words, no naira.
    const p = plan({ sim: { ok: true, receivedRaw: '5330000', receivedUi: 0.0533 } });
    const promise = byLabel(demoRows(aaplx, p), /Promise/);
    expect(promise.state).toBe('no');
    expect(promise.value).not.toContain('₦');
    expect(promise.value).toBe('Just short of the promise');
    expect(promiseUnits(aaplx, p)).toMatch(/AAPLx \(simulated\) < .* floor$/);
  });

  it('no simulation means no ticks on the result rows', () => {
    const rows = demoRows(aaplx, plan({ sim: undefined }));
    expect(byLabel(rows, /Promise/).state).toBe('info');
    expect(byLabel(rows, /Promise/).label).toMatch(/not simulated/);
  });

  it('showcase gift: 0 left only when the simulation measured 0', () => {
    const zero = demoRows(aaplx, plan({ standIn: false, sim: { ok: true, receivedRaw: '5390000', receivedUi: 0.0539, giftLeftLamports: 0, giftLeftUsdcRaw: '0' } }));
    expect(byLabel(zero, /empties/)).toMatchObject({ state: 'ok', value: '0 left (simulated)' });
    const left = demoRows(aaplx, plan({ standIn: false, sim: { ok: true, receivedRaw: '5390000', receivedUi: 0.0539, giftLeftLamports: 5000, giftLeftUsdcRaw: '0' } }));
    expect(byLabel(left, /empties/)).toMatchObject({ state: 'no', value: '0 USDC and 0.000005 SOL left (simulated)' });
    const unmeasured = demoRows(aaplx, plan({ standIn: false }));
    expect(byLabel(unmeasured, /empties/).state).toBe('info');
  });

  it('price row ticks only for a CoinGecko price', () => {
    expect(demoRows(aaplx, plan())[0]).toMatchObject({ state: 'ok', label: 'Price from CoinGecko' });
    const recorded = demoRows(aaplx, plan({ priceSource: 'fixture' }))[0];
    expect(recorded.state).toBe('info');
    expect(recorded.label).toMatch(/^Recorded price from /);
    expect(demoRows(usdc, plan({ priceSource: 'fixture' }))[0]).toMatchObject({ state: 'info', value: '1 digital dollar = $1' });
  });
});
