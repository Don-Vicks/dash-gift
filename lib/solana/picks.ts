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

/**
 * CoinGecko quote for a pick (the CoinGecko module falls back to its own cache/fixtures). No CoinGecko price → no
 * claim: the Lighthouse floor is a promise at CoinGecko's price, so we refuse rather than price it some other way.
 * USDC is the one exception: dollars into dollars is a plain transfer at 1.
 */
export async function getQuoteForPick(pick: Pick): Promise<PickQuote> {
  try {
    const { getPickQuote } = await import('@/lib/coingecko/quotes');
    const q = await getPickQuote(pick.id);
    if (q.priceUsd > 0) return q;
  } catch {
    // fall through
  }
  if (pick.id === 'usdc') return { pickId: pick.id, priceUsd: 1, priceNgn: 0, source: 'fixture', ts: Math.floor(Date.now() / 1000) };
  throw new ClaimError('OTHER', "CoinGecko has no price for this coin right now, so we can't promise an amount. Pick another, or try again in a minute.");
}
