// The four check rows on the /demo result screen. Each row shows only what was measured: a tick needs a real result
// behind it, and anything not checked says so (state 'info') instead of showing a tick.
import type { ClaimPlanResponse } from '@/lib/api-contract';
import type { Pick } from '@/lib/types';
import { formatDateWAT, formatNairaPrice, formatQty } from './format';
import { words } from './picks';

export type DemoRowState = 'ok' | 'no' | 'info';
export type DemoRowData = { state: DemoRowState; label: string; value: string };

export function demoRows(pick: Pick, plan: ClaimPlanResponse): DemoRowData[] {
  const unit = pick.symbol || 'tokens';
  const sim = plan.sim;
  const simOk = sim?.ok === true;
  const unitNgn = plan.expectedOutUi > 0 && plan.expectedNgn > 0 ? plan.expectedNgn / plan.expectedOutUi : null;

  const price: DemoRowData =
    plan.priceSource === 'coingecko'
      ? { state: 'ok', label: 'Price from CoinGecko', value: unitNgn ? `${formatNairaPrice(unitNgn)} a ${words(pick).one}` : '--' }
      : pick.id === 'usdc'
        ? { state: 'info', label: 'Price', value: '1 USDC = $1 (no swap)' }
        : { state: 'info', label: `Recorded price from ${formatDateWAT(plan.priceTs)}`, value: unitNgn ? `${formatNairaPrice(unitNgn)} a ${words(pick).one}` : '--' };

  const route: DemoRowData = { state: plan.route ? 'ok' : 'no', label: 'Route found (Jupiter)', value: plan.route || '--' };

  const floor = `${formatQty(plan.floorUi)} ${unit}`;
  let promise: DemoRowData;
  if (!sim) {
    promise = { state: 'info', label: 'Promise check: not simulated', value: `Quoted ${formatQty(plan.expectedOutUi)} ${unit}, floor ${floor}` };
  } else if (simOk && sim.receivedRaw != null) {
    const passed = BigInt(sim.receivedRaw) >= BigInt(plan.floorRaw);
    promise = {
      state: passed ? 'ok' : 'no',
      label: passed ? 'Promise check passed' : 'Promise check failed',
      value: `${formatQty(sim.receivedUi)} ${unit} (simulated) ${passed ? '≥' : '<'} ${formatQty(plan.floorUi)} floor`,
    };
  } else if (sim.code === 'COMPUTE') {
    // Ran out of compute before the check: the promise was never tested, so it did not fail.
    promise = { state: 'info', label: 'Promise check: not reached', value: 'Route too heavy, try another' };
  } else {
    promise = { state: 'no', label: 'Promise check', value: `Not passed. Floor ${floor}` };
  }

  let empties: DemoRowData;
  if (plan.standIn) {
    empties = { state: 'info', label: 'Gift empties to zero', value: 'Skipped: stand-in wallet, not a real gift' };
  } else if (simOk && sim?.giftLeftLamports != null && sim.giftLeftUsdcRaw != null) {
    const zero = sim.giftLeftLamports === 0 && BigInt(sim.giftLeftUsdcRaw) === 0n;
    empties = {
      state: zero ? 'ok' : 'no',
      label: 'Gift empties to zero',
      value: zero ? '0 left (simulated)' : `${formatQty(Number(sim.giftLeftUsdcRaw) / 1e6)} USDC and ${formatQty(sim.giftLeftLamports / 1e9)} SOL left (simulated)`,
    };
  } else {
    const unmeasured = simOk || sim?.code === 'COMPUTE';
    empties = { state: unmeasured ? 'info' : 'no', label: 'Gift empties to zero', value: unmeasured ? 'Not measured' : '--' };
  }

  return [price, route, promise, empties];
}
