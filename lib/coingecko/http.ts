// Shared response helpers for /api/cg/* routes.
import { NextResponse } from 'next/server';

// Vercel's CDN reads its own header (Next overrides Cache-Control on dynamic routes): prices are shared for 15 s
// and served stale for up to a minute while refreshing, so a page doesn't wait on CoinGecko.
export const CACHE_HEADERS = {
  'Cache-Control': 's-maxage=15, stale-while-revalidate=60',
  'Vercel-CDN-Cache-Control': 'max-age=15, stale-while-revalidate=60',
};

export const ok = <T>(body: T) => NextResponse.json(body, { headers: CACHE_HEADERS });
export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Unexpected error');
