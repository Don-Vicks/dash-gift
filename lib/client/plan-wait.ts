// While a claim plan loads: what the screen says, and whether a plan fetched early is still fresh enough to show.

/** First line changes after this long (the normal wait for a swap is about 5-13 s). */
export const PLAN_WAIT_SOFT_MS = 4_000;
/** Only a wait well past normal gets the "this can take a while" line, so a normal wait never reads as a problem. */
export const PLAN_WAIT_LONG_MS = 20_000;
/** A plan fetched before the tap is shown only with at least this much of its price hold left, so there is time to read. */
export const PREFETCH_MIN_LEFT_MS = 20_000;

/** wait: 0 at first, 1 after PLAN_WAIT_SOFT_MS, 2 after PLAN_WAIT_LONG_MS. */
export function planningWords(wait: 0 | 1 | 2, pick: { id: string; name: string } | null): string {
  if (wait === 2) return 'Still checking. This can take up to 30 seconds. Nothing has moved.';
  if (wait === 1 && pick) {
    // Dollars (and every bank cash-out) is no swap, so there is no price to hunt for: just say it is being readied.
    return pick.id === 'usdc' ? 'Getting your dollars ready…' : `Finding the best price for ${pick.name}…`;
  }
  return 'Checking the price';
}

/** An early plan is used only while enough of its hold is left; otherwise fetch a fresh one. */
export function freshEnough(untilMs: number, nowMs: number): boolean {
  return untilMs - nowMs >= PREFETCH_MIN_LEFT_MS;
}
