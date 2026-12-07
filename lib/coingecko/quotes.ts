// Prices in USD and naira for each gift choice.
//   coins with a coingeckoId  -> /coins/markets (price, 7d change, 7d sparkline)
//   xStocks / any other mint  -> onchain token_price (+ top pool address, pool daily candles for the sparkline)
// priceNgn = priceUsd x the CoinGecko reference rate.
import type { PickQuote } from '@/lib/types';
import { cgGet, fixtures, TTL, type Source } from './client';
import { getNairaRates } from './rates';
import { getTokenPools, resolvePick, topPool, type OhlcvResponse } from './tokens';

interface MarketRow {
  id: string;
  current_price: number;
  price_change_percentage_7d_in_currency?: number | null;
  sparkline_in_7d?: { price?: number[] };
}
interface TokenPriceResponse { data: { attributes: { token_prices: Record<string, string | null> } } }

export async function getPickQuote(pickId: string): Promise<PickQuote> {
  const [q] = await getPickQuotes([pickId]);
  if (!q) throw new Error(`No quote for ${pickId}`);
  return q;
}

/** Quotes for many ids at once (one markets call, one onchain price call). Unknown/unpriced ids are dropped. */
export async function getPickQuotes(ids: string[]): Promise<PickQuote[]> {
  const unique = [...new Set(ids.map((s) => s.trim()).filter(Boolean))];
  const resolved = unique.map((id) => ({ id, ...resolvePick(id) }));
  const rates = await getNairaRates();

  const cgIds = [...new Set(resolved.map((r) => r.pick?.coingeckoId).filter((x): x is string => !!x))];
  const markets = new Map<string, MarketRow>();
  let marketsSource: Source = 'fixture';
  let marketsTs = 0;
  if (cgIds.length) {
    const m = await cgGet<MarketRow[]>({
      kind: 'cg',
      path: `/coins/markets?vs_currency=usd&ids=${cgIds.join(',')}&sparkline=true&price_change_percentage=7d`,
      ttlMs: TTL.prices,
      fixture: () => ({
        data: (fixtures.markets.data as MarketRow[]).filter((r) => cgIds.includes(r.id)),
        fetchedAt: fixtures.markets.fetchedAt,
      }),
    });
    m.data.forEach((r) => markets.set(r.id, r));
    marketsSource = m.source;
    marketsTs = m.ts;
  }

  const chainMints = [...new Set(resolved.filter((r) => !r.pick?.coingeckoId || !markets.has(r.pick.coingeckoId)).map((r) => r.mint))];
  let prices: Record<string, string | null> = {};
  let chainSource: Source = 'fixture';
  let chainTs = 0;
  if (chainMints.length) {
    const p = await cgGet<TokenPriceResponse>({
      kind: 'onchain',
      path: `/simple/networks/solana/token_price/${chainMints.join(',')}`,
      ttlMs: TTL.prices,
      fixture: () => ({
        data: {
          data: {
            attributes: {
              token_prices: Object.fromEntries(
                chainMints.map((m) => [m, (fixtures.tokenPrices.data as Record<string, string>)[m] ?? null]),
              ),
            },
          },
        },
        fetchedAt: fixtures.tokenPrices.fetchedAt,
      }),
    });
    prices = p.data.data.attributes.token_prices ?? {};
    chainSource = p.source;
    chainTs = p.ts;
  }

  const out: PickQuote[] = [];
  for (const r of resolved) {
    const cgId = r.pick?.coingeckoId;
    const row = cgId ? markets.get(cgId) : undefined;
    const poolAddress = await bestEffort(async () => topPool((await getTokenPools(r.mint)).data)?.address);
    if (row && cgId) {
      out.push({
        pickId: r.pick!.id,
        priceUsd: row.current_price,
        priceNgn: row.current_price * rates.referenceNgnPerUsd,
        change7dPct: row.price_change_percentage_7d_in_currency ?? undefined,
        sparkline7d: row.sparkline_in_7d?.price ? downsample(row.sparkline_in_7d.price, 42) : undefined,
        poolAddress,
        source: marketsSource === 'coingecko' && rates.source === 'coingecko' ? 'coingecko' : 'fixture',
        ts: marketsTs,
      });
      continue;
    }
    const priceUsd = Number(prices[r.mint]);
    if (!(priceUsd > 0)) continue;
    const week = poolAddress ? await bestEffort(() => weeklyCandles(poolAddress)) : undefined;
    out.push({
      pickId: r.pick?.id ?? r.mint,
      priceUsd,
      priceNgn: priceUsd * rates.referenceNgnPerUsd,
      change7dPct: week && week.length > 1 ? ((week[week.length - 1] - week[0]) / week[0]) * 100 : undefined,
      sparkline7d: week,
      poolAddress,
      source: chainSource === 'coingecko' && rates.source === 'coingecko' ? 'coingecko' : 'fixture',
      ts: chainTs,
    });
  }
  return out;
}

/** Last 8 daily closes of a pool (a 7-day window). Not in fixtures: live only, undefined offline. */
async function weeklyCandles(pool: string): Promise<number[] | undefined> {
  if (process.env.COINGECKO_OFFLINE === '1') return undefined;
  const r = await cgGet<OhlcvResponse>({
    kind: 'onchain',
    path: `/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&limit=8&currency=usd`,
    ttlMs: TTL.info,
  });
  const list = [...(r.data.data?.attributes?.ohlcv_list ?? [])].sort((a, b) => a[0] - b[0]);
  const closes = list.map((c) => c[4]).filter((x) => x > 0);
  return closes.length > 1 ? closes : undefined;
}

async function bestEffort<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try { return await fn(); } catch { return undefined; }
}

function downsample(a: number[], n: number): number[] {
  if (a.length <= n) return a;
  const step = (a.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => a[Math.round(i * step)]);
}
