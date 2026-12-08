// The four check rows on the /demo result screen. Each row shows only what was measured: a tick needs a real result
// behind it, and anything not checked says so (state 'info') instead of showing a tick.
// The rows use plain words and naira only; token units (AAPLx, USDC, SOL) and the floor go in "For the curious" (promiseUnits).
import type { ClaimPlanResponse } from '@/lib/api-contract';
import type { Pick } from '@/lib/types';
import { DEFAULT_TOLERANCE_PCT } from '@/lib/solana/constants';
import { floorNaira100, formatDateWAT, formatNaira, formatNairaPrice, formatNairaReceived, formatQty } from './format';
import { words } from './picks';

export type DemoRowState = 'ok' | 'no' | 'info';
export type DemoRowData = { state: DemoRowState; label: string; value: string };

export function demoRows(pick: Pick, plan: ClaimPlanResponse): DemoRowData[] {
  const sim = plan.sim;
  const simOk = sim?.ok === true;
  const unitNgn = plan.expectedOutUi > 0 && plan.expectedNgn > 0 ? plan.expectedNgn / plan.expectedOutUi : null;

  const price: DemoRowData =
    plan.priceSource === 'coingecko'
      ? { state: 'ok', label: 'Price from CoinGecko', value: unitNgn ? `${formatNairaPrice(unitNgn)} per ${words(pick).one}` : '--' }
      : pick.id === 'usdc'
        ? { state: 'info', label: 'Price', value: '1 digital dollar = $1' }
        : { state: 'info', label: `Recorded price from ${formatDateWAT(plan.priceTs)}`, value: unitNgn ? `${formatNairaPrice(unitNgn)} per ${words(pick).one}` : '--' };

  // Plain words only: the raw route name (pool names, "Direct transfer") stays in the "For the curious" panel.
  const noSwap = pick.id === 'usdc' || plan.route === 'Direct transfer';
  const route: DemoRowData = noSwap
    ? { state: 'info', label: 'Swap', value: 'No swap needed' }
    : { state: plan.route ? 'ok' : 'no', label: 'Best price', value: plan.route ? 'Found' : 'Not found' };

  let promise: DemoRowData;
  if (!sim) {
    promise = { state: 'info', label: 'Promise check: not simulated', value: 'Not tested this time' };
  } else if (simOk && sim.receivedRaw != null) {
    const passed = BigInt(sim.receivedRaw) >= BigInt(plan.floorRaw);
    const op = passed ? '≥' : '<';
    // Naira only (what the receiver understands); the token units the chain checked are in promiseUnits.
    const receivedNgn = unitNgn != null && sim.receivedUi != null ? sim.receivedUi * unitNgn : null;
    // Rounding (received to ₦10, promise down to ₦100) can flip a near miss: never show "₦19,750 < ₦19,700".
    // When the rounded naira figures would contradict the chain's check, say it in words (units are in "For the curious").
    const recvShown = receivedNgn != null ? Math.round(receivedNgn / 10) * 10 : null;
    const floorShown = plan.floorNgn > 0 ? floorNaira100(plan.floorNgn) : null;
    const nairaAgrees = recvShown != null && floorShown != null && (passed ? recvShown >= floorShown : recvShown < floorShown);
    promise = {
      state: passed ? 'ok' : 'no',
      label: passed ? 'Promise check passed' : 'Promise check failed',
      value: nairaAgrees ? `${formatNairaReceived(receivedNgn)} ${op} ${formatNaira(floorShown)}` : passed ? 'At least the promise' : 'Just short of the promise',
    };
  } else if (sim.code === 'COMPUTE') {
    // Ran out of compute before the check: the promise was never tested, so it did not fail.
    promise = { state: 'info', label: 'Promise check: not reached', value: 'Route too heavy, try another' };
  } else {
    promise = { state: 'no', label: 'Promise check', value: 'Not passed, so nothing would move' };
  }

  let empties: DemoRowData;
  if (plan.standIn) {
    empties = { state: 'info', label: 'Gift empties to zero', value: 'Skipped: practice gift, nothing to empty' };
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

/** The promise check in token units, for the "For the curious" panel: what the chain compared. */
export function promiseUnits(pick: Pick, plan: ClaimPlanResponse): string {
  const unit = pick.symbol || 'tokens';
  const floor = `${formatQty(plan.floorUi)} ${unit} floor`;
  const sim = plan.sim;
  if (sim?.ok === true && sim.receivedRaw != null) {
    const op = BigInt(sim.receivedRaw) >= BigInt(plan.floorRaw) ? '≥' : '<';
    return `${formatQty(sim.receivedUi)} ${unit} (simulated) ${op} ${floor}`;
  }
  return `quoted ${formatQty(plan.expectedOutUi)} ${unit}, ${floor}`;
}

/**
 * The floor written out for the "For the curious" panel, from the same inputs the server used:
 * dollars in ÷ CoinGecko price × (1 − 1.5%) = floor (times 1 + 1e-6, then rounded up: lib/solana/floor.ts). USDC has no swap and no buffer, so there is no sum to show.
 * Returns null when the written-out sum would not match the plan's floor, so the screen never shows invented maths.
 */
export function floorMaths(pick: Pick, plan: ClaimPlanResponse, usdcIn: number | null | undefined): string | null {
  if (pick.id === 'usdc' || !(typeof usdcIn === 'number' && usdcIn > 0) || !(plan.priceUsd > 0) || !(plan.floorUi > 0)) return null;
  const sum = (usdcIn / plan.priceUsd) * (1 - DEFAULT_TOLERANCE_PCT / 100);
  if (Math.abs(sum - plan.floorUi) > sum * 1e-4) return null;
  return `$${usdcIn.toFixed(2)} ÷ $${plan.priceUsd} × (1 − ${DEFAULT_TOLERANCE_PCT}%) = ${plan.floorUi} ${pick.symbol || 'tokens'} (plus one part in a million, then rounded up)`;
}
