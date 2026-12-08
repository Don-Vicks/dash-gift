// Prices in USD and naira for each gift choice.
//   coins with a coingeckoId  -> /coins/markets (price, 7d change, 7d sparkline)
//   xStocks / any other mint  -> onchain token_price (+ top pool address, pool daily candles for the sparkline)
//   no key (and not offline)  -> /coins/markets is only a dated fixture, so coins are priced live through the
//                                keyless onchain token_price too; the fixture row is the fallback.
// priceNgn = priceUsd x the CoinGecko reference rate.
// priceSource/priceTs say where the USD price came from; rateSource/rateTs where the naira rate came from.
import type { PickQuote } from '@/lib/types';
import { cgGet, fixtures, isOffline, TTL, type Source } from './client';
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

  // A fixture markets row is a week-old price: without a key, ask the keyless onchain endpoint for coins too.
  const marketsLive = marketsSource === 'coingecko';
  const chainFor = (r: (typeof resolved)[number]) =>
    !r.pick?.coingeckoId || !markets.has(r.pick.coingeckoId) || (!marketsLive && !isOffline());
  const chainMints = [...new Set(resolved.filter(chainFor).map((r) => r.mint))];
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

  // Pool lookups (and pool candles) for every pick at once, not one after another: a cold call for nine
  // picks was waiting on nine pool lookups in a row.
  const rowFor = (r: (typeof resolved)[number]) => (r.pick?.coingeckoId ? markets.get(r.pick.coingeckoId) : undefined);
  const pools = await Promise.all(
    resolved.map((r) => bestEffort(async () => topPool((await getTokenPools(r.mint)).data)?.address)),
  );
  // A listed coin's top pool often holds it as the quote token (wSOL: MONERO / SOL, USDC: MONERO / USDC),
  // so pool candles would chart another coin. Listed coins keep the markets row's 7-day history.
  const weeks = await Promise.all(
    resolved.map((r, i) => {
      const pool = pools[i];
      return !rowFor(r) && pool && Number(prices[r.mint]) > 0 ? bestEffort(() => weeklyCandles(pool)) : undefined;
    }),
  );

  const out: PickQuote[] = [];
  for (const [i, r] of resolved.entries()) {
    const cgId = r.pick?.coingeckoId;
    const row = rowFor(r);
    const poolAddress = pools[i];
    const chainPrice = Number(prices[r.mint]);
    // Use the markets row when it is live, or when no live onchain price beat the fixture row.
    if (row && cgId && (marketsLive || !(chainSource === 'coingecko' && chainPrice > 0))) {
      out.push({
        pickId: r.pick!.id,
        priceUsd: row.current_price,
        priceNgn: row.current_price * rates.referenceNgnPerUsd,
        change7dPct: row.price_change_percentage_7d_in_currency ?? undefined,
        sparkline7d: row.sparkline_in_7d?.price ? downsample(row.sparkline_in_7d.price, 42) : undefined,
        poolAddress,
        ...sources(marketsSource, marketsTs, rates),
      });
      continue;
    }
    if (!(chainPrice > 0)) continue;
    const week = weeks[i];
    out.push({
      pickId: r.pick?.id ?? r.mint,
      priceUsd: chainPrice,
      priceNgn: chainPrice * rates.referenceNgnPerUsd,
      change7dPct: row
        ? row.price_change_percentage_7d_in_currency ?? undefined
        : week ? ((week[week.length - 1] - week[0]) / week[0]) * 100 : undefined,
      sparkline7d: row ? (row.sparkline_in_7d?.price ? downsample(row.sparkline_in_7d.price, 42) : undefined) : week,
      poolAddress,
      ...sources(chainSource, chainTs, rates),
    });
  }
  return out;
}

/** `source` stays 'coingecko' only when both the price and the naira rate are live (real claims rely on it). */
function sources(priceSource: Source, priceTs: number, rates: { source: Source; ts: number }) {
  return {
    source: priceSource === 'coingecko' && rates.source === 'coingecko' ? 'coingecko' : 'fixture',
    ts: priceTs,
    priceSource, priceTs,
    rateSource: rates.source, rateTs: rates.ts,
  } as const;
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
