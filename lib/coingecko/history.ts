// Tier 2: naira value over time for a pick (6-month history on the choice cards).
//   coins with a coingeckoId -> /coins/{id}/market_chart?vs_currency=ngn&days=N (daily points)
//   everything else          -> top pool daily candles (any plan) x the CoinGecko reference rate
import type { HistoryResponse } from '@/lib/api-contract';
import { cgGet, fixtures, TTL } from './client';
import { getNairaRates } from './rates';
import { getTokenPools, resolvePick, topPool, type OhlcvResponse } from './tokens';

interface MarketChart { prices: Array<[number, number]> }

export async function getHistory(idOrMint: string, days = 180): Promise<HistoryResponse> {
  const d = Math.min(365, Math.max(7, Math.floor(days) || 180));
  const { pick, mint } = resolvePick(idOrMint);
  const pickId = pick?.id ?? mint;
  const sliceFixture = () => {
    const series = (fixtures.history.data as unknown as Record<string, Array<[number, number]>>)[pickId];
    if (!series) return undefined;
    const cut = series[series.length - 1][0] - d * 86_400;
    return { data: series.filter((p) => p[0] >= cut), fetchedAt: fixtures.history.fetchedAt };
  };
  const fromFixture = (): HistoryResponse | undefined => {
    const f = sliceFixture();
    return f && f.data.length ? { pickId, points: f.data.map(([ts, priceNgn]) => ({ ts, priceNgn })), source: 'fixture' } : undefined;
  };

  try {
    if (pick?.coingeckoId) {
      const r = await cgGet<MarketChart>({
        kind: 'cg',
        path: `/coins/${pick.coingeckoId}/market_chart?vs_currency=ngn&days=${d}`,
        ttlMs: TTL.history,
        fixture: () => {
          const f = sliceFixture();
          return f ? { data: { prices: f.data.map(([ts, v]) => [ts * 1000, v] as [number, number]) }, fetchedAt: f.fetchedAt } : undefined;
        },
      });
      return { pickId, points: daily(r.data.prices.map(([ms, v]) => ({ ts: Math.floor(ms / 1000), priceNgn: v }))), source: r.source };
    }
    const pools = await getTokenPools(mint);
    const pool = topPool(pools.data)?.address;
    if (!pool) throw new Error('no pool');
    const [ohlcv, rates] = await Promise.all([
      cgGet<OhlcvResponse>({
        kind: 'onchain',
        path: `/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&limit=${d}&currency=usd`,
        ttlMs: TTL.history,
      }),
      getNairaRates(),
    ]);
    const points = ohlcv.data.data.attributes.ohlcv_list
      .map((c) => ({ ts: c[0], priceNgn: c[4] * rates.referenceNgnPerUsd }))
      .sort((a, b) => a.ts - b.ts);
    if (!points.length) throw new Error('no candles');
    return { pickId, points, source: 'coingecko' };
  } catch (err) {
    const f = fromFixture();
    if (f) return f;
    throw err;
  }
}

/** Keep one point per UTC day (market_chart can return hourly points for short ranges). */
function daily(p: Array<{ ts: number; priceNgn: number }>) {
  const byDay = new Map<number, { ts: number; priceNgn: number }>();
  for (const x of p) byDay.set(Math.floor(x.ts / 86_400), x);
  return [...byDay.values()].sort((a, b) => a.ts - b.ts);
}
