// The naira amount on a gift's preview card comes from the chain, never from the link.
// Real USDC in the gift key × CoinGecko's naira rate, floored. Empty key, bad key or a slow / failing RPC → no amount.
import { PublicKey } from '@solana/web3.js';
import { getNairaRates } from '@/lib/coingecko/rates';
import { getConnection } from '@/lib/solana/rpc';
import { getGiftState } from '@/lib/solana/state';

export interface CardAmountDeps {
  usdcRaw: (pk: string) => Promise<bigint>;
  ngnPerUsd: () => Promise<number>;
  timeoutMs?: number;
  now?: () => number;
}

const TTL_MS = 60_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; ngn: number | undefined }>();

/** Naira from raw USDC (6 decimals) at a rate, floored to whole naira. Undefined for zero / bad input. */
export function nairaFromUsdc(usdcRaw: bigint, ngnPerUsd: number): number | undefined {
  if (usdcRaw <= 0n || !(ngnPerUsd > 0) || !Number.isFinite(ngnPerUsd)) return undefined;
  const n = Math.floor((Number(usdcRaw) / 1e6) * ngnPerUsd);
  return n >= 1 ? n : undefined;
}

export function isPubkey(s: string | null | undefined): s is string {
  if (!s || s.length < 32 || s.length > 44) return false;
  try { new PublicKey(s); return true; } catch { return false; }
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

const defaultDeps: CardAmountDeps = {
  usdcRaw: async (pk) => (await getGiftState(getConnection(), pk)).usdcRaw,
  ngnPerUsd: async () => (await getNairaRates()).referenceNgnPerUsd,
};

/** The amount to print on the card for gift key `pk`, or undefined for the generic card. Never throws. */
export async function cardAmount(pk: string | null | undefined, deps: CardAmountDeps = defaultDeps): Promise<number | undefined> {
  if (!isPubkey(pk)) return undefined;
  const now = (deps.now ?? Date.now)();
  const hit = cache.get(pk);
  if (hit && now - hit.at < TTL_MS) return hit.ngn;
  let ngn: number | undefined;
  try {
    const [raw, rate] = await withTimeout(Promise.all([deps.usdcRaw(pk), deps.ngnPerUsd()]), deps.timeoutMs ?? 4_000);
    ngn = nairaFromUsdc(raw, rate);
  } catch {
    return undefined; // don't cache failures: the next fetch may get through
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(pk, { at: now, ngn });
  return ngn;
}

export const clearCardAmountCache = () => cache.clear();
