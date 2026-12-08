import { describe, expect, it } from 'vitest';
import type { ClaimPlanResponse } from '@/lib/api-contract';
import { demoRows } from '@/lib/client/demo-rows';
import { PRESETS } from '@/lib/solana/constants';

const usdc = PRESETS.find((p) => p.id === 'usdc')!;
const aaplx = PRESETS.find((p) => p.id === 'aaplx')!;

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
    expect(empties.value).toBe('Skipped: stand-in wallet, not a real gift');
    expect(rows.some((r) => /0 left/.test(r.value))).toBe(false);
  });

  it('promise row shows the simulated amount, not the quote', () => {
    const promise = byLabel(demoRows(aaplx, plan()), /Promise/);
    expect(promise.state).toBe('ok');
    expect(promise.value).toContain('0.0539');
    expect(promise.value).toContain('(simulated)');
    expect(promise.value).not.toContain('0.054 ');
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
    expect(demoRows(usdc, plan({ priceSource: 'fixture' }))[0]).toMatchObject({ state: 'info', value: '1 USDC = $1 (no swap)' });
  });
});
