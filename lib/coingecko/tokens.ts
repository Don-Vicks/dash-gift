// Pick resolution and small shared helpers for onchain (GeckoTerminal-shaped) responses.
import { PRESETS, SHELF_EXTRAS } from '@/lib/solana/constants';
import type { Pick } from '@/lib/types';
import { cgGet, fixtures, TTL, type Fetched } from './client';

export const ALL_PICKS: Pick[] = [...PRESETS, ...SHELF_EXTRAS];

/** A pick id ('aaplx'), a mint of an allowlisted pick, or an arbitrary mint. */
export function resolvePick(idOrMint: string): { pick?: Pick; mint: string } {
  const q = idOrMint.trim();
  const byId = ALL_PICKS.find((p) => p.id === q.toLowerCase());
  if (byId) return { pick: byId, mint: byId.mint };
  const byMint = ALL_PICKS.find((p) => p.mint === q);
  return { pick: byMint, mint: q };
}

export function isAllowlisted(mint: string): Pick | undefined {
  return ALL_PICKS.find((p) => p.mint === mint);
}

export interface TokenInfoAttrs {
  address: string;
  name?: string;
  symbol?: string;
  coingecko_coin_id?: string | null;
  gt_score?: number | null;
  gt_verified?: boolean;
  holders?: { count?: number | null; distribution_percentage?: { top_10?: string | null } | null } | null;
  mint_authority?: string | null;
  freeze_authority?: string | null;
  image_url?: string | null;
  image?: { thumb?: string | null; small?: string | null; large?: string | null } | null;
}
export interface PoolAttrs {
  address: string;
  name?: string;
  pool_created_at?: string | null;
  token_price_usd?: string | null;
  reserve_in_usd?: string | null;
  volume_usd?: { h24?: string | null };
}
export interface PoolsResponse { data: Array<{ attributes: PoolAttrs }> }
export interface OhlcvResponse { data: { attributes: { ohlcv_list: number[][] } } }

export function getTokenInfo(mint: string): Promise<Fetched<{ data: { attributes: TokenInfoAttrs } }>> {
  return cgGet({
    kind: 'onchain',
    path: `/networks/solana/tokens/${mint}/info`,
    ttlMs: TTL.info,
    fixture: () => {
      const d = (fixtures.tokenInfo.data as Record<string, unknown>)[mint];
      return d ? { data: d as { data: { attributes: TokenInfoAttrs } }, fetchedAt: fixtures.tokenInfo.fetchedAt } : undefined;
    },
  });
}

/** Pools come back sorted by liquidity, so [0] is the top pool. */
export function getTokenPools(mint: string): Promise<Fetched<PoolsResponse>> {
  return cgGet({
    kind: 'onchain',
    path: `/networks/solana/tokens/${mint}/pools`,
    ttlMs: TTL.info,
    fixture: () => {
      const d = (fixtures.tokenPools.data as Record<string, unknown>)[mint];
      return d ? { data: d as PoolsResponse, fetchedAt: fixtures.tokenPools.fetchedAt } : undefined;
    },
  });
}

export function topPool(p: PoolsResponse | undefined): PoolAttrs | undefined {
  return p?.data?.[0]?.attributes;
}
