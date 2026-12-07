// Two naira rates: CoinGecko's reference (USDC/NGN) and the street rate (Luno USDT/NGN).
import type { NairaRates } from '@/lib/types';
import { cgGet, fixtures, TTL } from './client';

interface SimplePrice { 'usd-coin'?: { ngn?: number } }
interface Tickers { tickers: Array<{ base: string; target: string; last: number; market?: { identifier?: string } }> }

export async function getNairaRates(): Promise<NairaRates> {
  const ref = await cgGet<SimplePrice>({
    kind: 'cg',
    path: '/simple/price?ids=usd-coin&vs_currencies=ngn',
    ttlMs: TTL.rates,
    fixture: () => ({ data: fixtures.simplePrice.data, fetchedAt: fixtures.simplePrice.fetchedAt }),
  });
  const referenceNgnPerUsd = ref.data['usd-coin']?.ngn;
  if (!referenceNgnPerUsd || !(referenceNgnPerUsd > 0)) throw new Error('CoinGecko returned no USDC/NGN rate');

  let streetNgnPerUsd: number | undefined;
  try {
    const t = await cgGet<Tickers>({
      kind: 'cg',
      path: '/coins/tether/tickers?exchange_ids=luno',
      ttlMs: TTL.rates,
      fixture: () => ({ data: fixtures.tickersLuno.data, fetchedAt: fixtures.tickersLuno.fetchedAt }),
    });
    streetNgnPerUsd = pickNgnLast(t.data);
  } catch {
    streetNgnPerUsd = undefined; // the street rate is a bonus; never block on it
  }
  return { referenceNgnPerUsd, streetNgnPerUsd, source: ref.source, ts: ref.ts };
}

/** Luno's USDT/NGN last price from a tickers response. */
export function pickNgnLast(t: Tickers): number | undefined {
  const row = t.tickers?.find((x) => x.target === 'NGN' && x.base === 'USDT' && (!x.market?.identifier || x.market.identifier === 'luno'));
  return row && row.last > 0 ? row.last : undefined;
}

export const toNgn = (usd: number, ngnPerUsd: number): number => usd * ngnPerUsd;
