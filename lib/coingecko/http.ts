// Shared response helpers for /api/cg/* routes.
import { NextResponse } from 'next/server';

export const CACHE_HEADERS = { 'Cache-Control': 's-maxage=15, stale-while-revalidate=60' };

export const ok = <T>(body: T) => NextResponse.json(body, { headers: CACHE_HEADERS });
export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });
export const message = (e: unknown) => (e instanceof Error ? e.message : 'Unexpected error');
