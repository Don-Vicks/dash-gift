// The naira amount on a gift's preview card comes from the chain, never from the link.
// Real USDC in the gift key × CoinGecko's naira rate, floored. Empty key, bad key or a slow / failing RPC → no amount.
// Only a key that looks like a Dash gift gets an amount: it must hold about GIFT_SOL_LAMPORTS of SOL and no more naira
// than a Dash can carry. So a link to any rich wallet (e.g. /g/1111…1111) can't preview as a big gift.
import { PublicKey } from '@solana/web3.js';
import { getNairaRates } from '@/lib/coingecko/rates';
import { GIFT_SOL_LAMPORTS, MAX_GIFT_NGN } from '@/lib/solana/constants';
import { getConnection } from '@/lib/solana/rpc';
import { getGiftState } from '@/lib/solana/state';
import { getSprayView } from '@/lib/solana/spray-state';

export interface CardAmountDeps {
  /** USDC (raw, 6 decimals) and SOL (lamports) held by the key, from one RPC round trip. */
  gift: (pk: string) => Promise<{ usdcRaw: bigint; lamports: number }>;
  ngnPerUsd: () => Promise<number>;
  timeoutMs?: number;
  now?: () => number;
}

const TTL_MS = 60_000;
/** A real /g gift is funded with exactly GIFT_SOL_LAMPORTS. Allow half to 1.5 times that. */
const MIN_GIFT_LAMPORTS = GIFT_SOL_LAMPORTS * 0.5;
const MAX_GIFT_LAMPORTS = GIFT_SOL_LAMPORTS * 1.5;
/** The largest Dash plus 5% for the rate moving after it was sent. */
const MAX_CARD_NGN = Math.floor(MAX_GIFT_NGN * 1.05);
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

/** The card amount for what a key holds, or undefined when the key doesn't look like a Dash gift. */
export function giftCardNaira(g: { usdcRaw: bigint; lamports: number }, ngnPerUsd: number): number | undefined {
  if (!(g.lamports >= MIN_GIFT_LAMPORTS && g.lamports <= MAX_GIFT_LAMPORTS)) return undefined;
  const ngn = nairaFromUsdc(g.usdcRaw, ngnPerUsd);
  return ngn !== undefined && ngn <= MAX_CARD_NGN ? ngn : undefined;
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

const defaultDeps: CardAmountDeps = {
  gift: async (pk) => {
    const { usdcRaw, lamports } = await getGiftState(getConnection(), pk);
    return { usdcRaw, lamports };
  },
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
    const [g, rate] = await withTimeout(Promise.all([deps.gift(pk), deps.ngnPerUsd()]), deps.timeoutMs ?? 4_000);
    ngn = giftCardNaira(g, rate);
  } catch {
    return undefined; // don't cache failures: the next fetch may get through
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(pk, { at: now, ngn });
  return ngn;
}

export const clearCardAmountCache = () => cache.clear();

// ---- Spray card (/api/og/spray and /s/<envelope>) ----
// The amount comes from the envelope's funding on chain (getSprayView), never from ?n= in the link.

/** What a Spray's preview card shows, or undefined for the generic "You're invited to a Spray" card. */
export interface SprayCardData {
  /** What every share held when funded, at today's CoinGecko rate, to the nearest ₦100. */
  total: number;
  n: number;
  left: number;
  state: 'open' | 'caught' | 'ended';
}

export interface SprayCardDeps {
  view: (envelope: string) => Promise<{ found: boolean; n: number; shares: Array<{ usdcRaw: bigint; status: string }> }>;
  ngnPerUsd: () => Promise<number>;
  timeoutMs?: number;
}

/** Pure: the card data from a Spray view and a rate. */
export function sprayCardNaira(view: Awaited<ReturnType<SprayCardDeps['view']>>, ngnPerUsd: number): SprayCardData | undefined {
  if (!view.found || !view.shares.length || !(view.n > 0)) return undefined;
  const raw = view.shares.reduce((s, x) => s + x.usdcRaw, 0n); // the funded amount, caught or not
  const ngn = nairaFromUsdc(raw, ngnPerUsd);
  if (!ngn) return undefined;
  const total = Math.max(100, Math.round(ngn / 100) * 100);
  const left = view.shares.filter((s) => s.status === 'funded').length;
  // 'All caught!' only when guests caught every share; any taken back means the host ended it (the party screen's 'Party over!').
  const has = (st: string) => view.shares.some((s) => s.status === st);
  const state = left > 0 ? 'open' : !has('reclaimed') && has('caught') ? 'caught' : 'ended';
  return { total, n: view.n, left, state };
}

const defaultSprayDeps: SprayCardDeps = {
  view: (e) => getSprayView(e), // no nHint: nothing from the link
  ngnPerUsd: async () => (await getNairaRates()).referenceNgnPerUsd,
};

/** The Spray card for envelope `e`. Bad key, not found, no rate, a slow RPC (2.5 s) or any error → undefined. Never throws. */
export async function sprayCard(e: string | null | undefined, deps: SprayCardDeps = defaultSprayDeps): Promise<SprayCardData | undefined> {
  if (!isPubkey(e)) return undefined;
  try {
    const [view, rate] = await withTimeout(Promise.all([deps.view(e), deps.ngnPerUsd()]), deps.timeoutMs ?? 2_500);
    return sprayCardNaira(view, rate);
  } catch {
    return undefined;
  }
}
