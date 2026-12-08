// Plain-words names for picks on receiver screens (brand.md plain-words table).
import type { Pick } from '@/lib/types';
import { PRESETS, SHELF_EXTRAS } from '@/lib/solana/constants';

export const ALL_PICKS: Pick[] = [...PRESETS, ...SHELF_EXTRAS];
/** Shown first on the choice screen; the rest sit behind "3 more". */
export const FIRST_PICKS = ['usdc', 'sol', 'aaplx'];

export function findPick(idOrMint: string): Pick | undefined {
  return ALL_PICKS.find((p) => p.id === idOrMint || p.mint === idOrMint);
}

interface Words { card: string; short: string; receipt: string; one: string; many: string; mark: string }

const WORDS: Record<string, Words> = {
  usdc: { card: 'Dollars (digital)', short: 'Dollars', receipt: 'Dollars (digital)', one: 'dollar', many: 'dollars', mark: '$' },
  sol: { card: 'Solana coin', short: 'Solana coin', receipt: 'Solana coin', one: 'coin', many: 'coins', mark: 'S' },
  aaplx: { card: 'Apple shares (digital)', short: 'Apple', receipt: 'Apple shares', one: 'share', many: 'shares', mark: 'A' },
  tslax: { card: 'Tesla shares (digital)', short: 'Tesla', receipt: 'Tesla shares', one: 'share', many: 'shares', mark: 'T' },
  nvdax: { card: 'Nvidia shares (digital)', short: 'Nvidia', receipt: 'Nvidia shares', one: 'share', many: 'shares', mark: 'N' },
  spyx: { card: 'S&P 500 (digital)', short: 'S&P 500', receipt: 'S&P 500 shares', one: 'share', many: 'shares', mark: 'S&P' },
  // Two gold cards, priced per share and per ounce: the names say which is which.
  gldx: { card: 'Gold (share-backed)', short: 'Gold shares', receipt: 'Gold shares', one: 'share', many: 'shares', mark: 'Au' },
  paxg: { card: 'Gold (1 oz token)', short: 'PAX Gold', receipt: 'PAX Gold', one: 'ounce', many: 'ounces', mark: 'Au' },
  usdy: { card: 'US Treasury bills', short: 'T-bills', receipt: 'US Treasury bills', one: 'unit', many: 'units', mark: 'T' },
};

export function words(pick: Pick): Words {
  return WORDS[pick.id] ?? {
    card: pick.label, short: pick.label, receipt: pick.label, one: 'unit', many: 'units',
    mark: pick.label.slice(0, 1).toUpperCase(),
  };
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
