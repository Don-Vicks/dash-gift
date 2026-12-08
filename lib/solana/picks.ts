// Resolve a pick id (or a pasted mint) and its CoinGecko price for the claim builder.
import { PublicKey, type Connection } from '@solana/web3.js';
import type { Pick, PickQuote } from '@/lib/types';
import { PRESETS, SHELF_EXTRAS } from './constants';
import { readMintFacts } from './floor';
import { ClaimError } from './claim';

const ALL: Pick[] = [...PRESETS, ...SHELF_EXTRAS];

export function findPick(idOrMint: string): Pick | undefined {
  const k = idOrMint.trim();
  return ALL.find((p) => p.id === k.toLowerCase() || p.mint === k);
}

export function isMint(s: string): boolean {
  try { return new PublicKey(s).toBase58() === s; } catch { return false; }
}

/** A pasted mint becomes a Tier B pick (the badge must clear it before a claim). */
export async function pickFromMint(conn: Connection, mint: string): Promise<Pick> {
  const f = await readMintFacts(conn, new PublicKey(mint));
  return {
    id: mint, label: 'Token', symbol: mint.slice(0, 4) + '…', mint, decimals: f.decimals,
    tokenProgram: f.tokenProgram, tier: 'B', shelf: 'other',
  };
}

/** A real claim or cash-out prices its floor only from a CoinGecko price this fresh (seconds). */
export const PRICE_MAX_AGE_S = 90;
export const PRICE_STALE_TEXT = 'CoinGecko prices are catching up. Try again in a minute.';

/** Refuse a quote that is a saved snapshot (fixture) or older than maxAgeS: a real floor needs today's price. */
export function assertLiveQuote(q: { source: PickQuote['source']; ts: number }, maxAgeS = PRICE_MAX_AGE_S, nowS = Math.floor(Date.now() / 1000)): void {
  if (q.source !== 'coingecko' || nowS - q.ts > maxAgeS) throw new ClaimError('PRICE_STALE', PRICE_STALE_TEXT);
}

/**
 * CoinGecko quote for a pick (the CoinGecko module falls back to its own cache/fixtures). No CoinGecko price → no
 * claim: the Lighthouse floor is a promise at CoinGecko's price, so we refuse rather than price it some other way.
 * USDC is the one exception: dollars into dollars is a plain transfer at 1.
 * requireLive (real claims): refuse a fixture or a price older than maxAgeS (PRICE_STALE). Demo and offline scripts
 * leave it off and keep the saved prices.
 */
export async function getQuoteForPick(pick: Pick, opts: { requireLive?: boolean; maxAgeS?: number } = {}): Promise<PickQuote> {
  let q: PickQuote | undefined;
  try {
    const { getPickQuote } = await import('@/lib/coingecko/quotes');
    q = await getPickQuote(pick.id);
  } catch {
    // fall through
  }
  if (q && q.priceUsd > 0) {
    // USDC needs no market price (dollars into dollars), so a saved USDC price never blocks a claim.
    if (opts.requireLive && pick.id !== 'usdc') assertLiveQuote(q, opts.maxAgeS);
    return q;
  }
  if (pick.id === 'usdc') {
    const ts = Math.floor(Date.now() / 1000);
    return { pickId: pick.id, priceUsd: 1, priceNgn: 0, source: 'fixture', ts, priceSource: 'fixture', priceTs: ts };
  }
  throw new ClaimError('OTHER', "CoinGecko has no price for this coin right now, so we can't promise an amount. Pick another, or try again in a minute.");
}
