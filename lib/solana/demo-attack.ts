// The demo's "break the promise" button: the same short-fill test as `pnpm attack short-fill`, in the browser.
// Pure helpers only (no network), so the plan route and the demo screen share them and tests can reach them.

export type DemoAttack = 'short-fill';

/** Short fill: the Lighthouse floor asks for 5% more than the CoinGecko promise, so the fill must fall short. */
export const SHORT_FILL_FLOOR_BUMP = 1.05;

/**
 * Build options for an attack named in a plan request. Only the demo (stand_in) path may ask for one, and only by
 * name: the bump is fixed here, never read from the client. Anything else is refused, so a real claim can't carry it.
 */
export function demoAttackOpts(b: { stand_in?: unknown; attack?: unknown }): { floorBump?: number } {
  if (b.attack === undefined || b.attack === null) return {};
  if (b.stand_in !== true) throw new Error('attack is only allowed on the demo (stand_in) path');
  if (b.attack !== 'short-fill') throw new Error(`unknown attack ${String(b.attack).slice(0, 40)}`);
  return { floorBump: SHORT_FILL_FLOOR_BUMP };
}

/** The last Lighthouse line in simulation logs (same filter as scripts/attack.ts), e.g. "... custom program error: 0x1771". */
export function lighthouseLine(logs: readonly string[] | undefined): string | undefined {
  return (logs ?? []).filter((l) => /L2TExM|0x1771|failed/i.test(l)).slice(-1)[0]?.trim() || undefined;
}

/** Solana Explorer's inspector for an unsigned message (base64): decodes every instruction, outside Dash. */
export function explorerInspectorUrl(messageBase64: string): string {
  return `https://explorer.solana.com/tx/inspector?cluster=mainnet-beta&message=${encodeURIComponent(messageBase64)}`;
}
