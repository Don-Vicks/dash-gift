// The naira amount on a gift's preview card comes from the chain, never from the link.
// Real USDC in the gift key × CoinGecko's naira rate, floored. Empty key, bad key or a slow / failing RPC → no amount.
// Only a key that looks like a Dash gift gets an amount: it must hold about GIFT_SOL_LAMPORTS of SOL and no more naira
// than a Dash can carry. So a link to any rich wallet (e.g. /g/1111…1111) can't preview as a big gift.
import { PublicKey } from '@solana/web3.js';
import { getNairaRates } from '@/lib/coingecko/rates';
import { GIFT_SOL_LAMPORTS, MAX_GIFT_NGN } from '@/lib/solana/constants';
import { getConnection } from '@/lib/solana/rpc';
import { getGiftState } from '@/lib/solana/state';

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
