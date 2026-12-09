// Plain-words names for picks on receiver screens (brand.md plain-words table).
import type { Pick } from '@/lib/types';
import { PRESETS, SHELF_EXTRAS } from '@/lib/solana/constants';

export const ALL_PICKS: Pick[] = [...PRESETS, ...SHELF_EXTRAS];
/** Shown first on the choice screen, in this order (the landing page's phone shows the same four); the rest sit behind "more". */
export const FIRST_PICKS = ['usdc', 'sol', 'aaplx', 'gldx'];

export function findPick(idOrMint: string): Pick | undefined {
  return ALL_PICKS.find((p) => p.id === idOrMint || p.mint === idOrMint);
}

/** `steady`: one plain line on the choice card saying how much the price moves. */
interface Words { card: string; short: string; receipt: string; one: string; many: string; mark: string; steady?: string }

const WORDS: Record<string, Words> = {
  usdc: { card: 'Dollars (digital)', short: 'Dollars', receipt: 'Dollars (digital)', one: 'dollar', many: 'dollars', mark: '$', steady: 'Follows the US dollar' },
  sol: { card: 'Solana coin', short: 'Solana coin', receipt: 'Solana coin', one: 'coin', many: 'coins', mark: 'S', steady: 'Goes up and down a lot' },
  aaplx: { card: 'Apple shares (digital)', short: 'Apple', receipt: 'Apple shares', one: 'share', many: 'shares', mark: 'A', steady: 'Follows the real share price' },
  tslax: { card: 'Tesla shares (digital)', short: 'Tesla', receipt: 'Tesla shares', one: 'share', many: 'shares', mark: 'T', steady: 'Follows the real share price' },
  nvdax: { card: 'Nvidia shares (digital)', short: 'Nvidia', receipt: 'Nvidia shares', one: 'share', many: 'shares', mark: 'N', steady: 'Follows the real share price' },
  spyx: { card: 'S&P 500 (digital)', short: 'S&P 500', receipt: 'S&P 500 shares', one: 'share', many: 'shares', mark: 'S&P', steady: 'Follows the real share price' },
  // Two gold cards, priced per share and per ounce: the names say which is which.
  gldx: { card: 'Gold (share-backed)', short: 'Gold shares', receipt: 'Gold shares', one: 'share', many: 'shares', mark: 'Au', steady: 'Follows the gold price' },
  paxg: { card: 'Gold (1 oz token)', short: 'PAX Gold', receipt: 'PAX Gold', one: 'ounce', many: 'ounces', mark: 'Au', steady: 'Follows the gold price' },
  usdy: { card: 'US Treasury bills', short: 'T-bills', receipt: 'US Treasury bills', one: 'unit', many: 'units', mark: 'T', steady: 'Follows the US dollar, earns a little interest' },
};

export function words(pick: Pick): Words {
  return WORDS[pick.id] ?? {
    card: pick.label, short: pick.label, receipt: pick.label, one: 'unit', many: 'units',
    mark: pick.label.slice(0, 1).toUpperCase(),
  };
}

/** Picks that follow a US share or fund price. The real price only moves while the US market is open. */
export const US_MARKET_PICKS = ['aaplx', 'tslax', 'nvdax', 'spyx', 'gldx'];

/** US stock market hours: Mon-Fri, 9:30am to 4pm New York time (summer time handled; holidays not). */
export function usMarketOpen(at: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  if (get('weekday') === 'Sat' || get('weekday') === 'Sun') return false;
  const mins = Number(get('hour')) * 60 + Number(get('minute'));
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

/** "per $1", "per coin", "per share" */
export function perUnit(pick: Pick): string {
  return pick.id === 'usdc' ? 'per $1' : `per ${words(pick).one}`;
}

/** "0.0406 shares", "$14.80" (dollars always show cents, never "$14.8"). */
export function qtyWords(pick: Pick, qty: string, n: number): string {
  if (pick.id === 'usdc') return Number.isFinite(n) ? `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `$${qty}`;
  return `${qty} ${n === 1 ? words(pick).one : words(pick).many}`;
}
