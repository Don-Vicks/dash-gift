// Small helpers for the Solana API routes.
import { NextResponse } from 'next/server';
import { ClaimError } from './claim';

export const json = <T>(body: T, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });

export function fail(e: unknown, status = 400) {
  if (e instanceof ClaimError) {
    const s = e.code === 'EMPTY_GIFT' ? 409 : e.code === 'OVERSIZE' || e.code === 'COMPUTE' ? 422 : e.code === 'PRICE_MOVED' ? 409 : status;
    return json({ error: e.message, code: e.code }, s);
  }
  const msg = e instanceof Error ? e.message : String(e);
  return json({ error: msg.slice(0, 300) }, status);
}

export async function readJson<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new Error('body must be JSON'); }
}

export function parseRaw(s: unknown, name: string): bigint {
  if (typeof s !== 'string' || !/^\d+$/.test(s)) throw new Error(`${name} must be a decimal string`);
  return BigInt(s);
}

export function assertPubkey(s: unknown, name: string): string {
  if (typeof s !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) throw new Error(`${name} must be a base58 public key`);
  return s;
}
