// verify-claim's CoinGecko history agreement: the price in the claim memo must sit inside CoinGecko's own price range
// for the hour around the memo's timestamp, widened by HISTORY_BAND_PCT.
//   pool in the memo → CoinGecko onchain pool OHLCV, hourly candles priced in USD for the picked token (any plan, keyless)
//   no pool, coin id  → /coins/{id}/market_chart/range (USD)
// Offline (COINGECKO_OFFLINE=1, no network) it falls back to bands recorded in lib/solana/fixtures/price-bands.json.
import { cgGet, TTL } from '@/lib/coingecko/client';
import type { OhlcvResponse } from '@/lib/coingecko/tokens';
import recorded from './fixtures/price-bands.json';
import { PRESETS, SHELF_EXTRAS, USDC_MINT } from './constants';

/** Stated band: memo price within CoinGecko's hourly low/high ± 2%. */
export const HISTORY_BAND_PCT = 2;

export interface PriceBand { low: number; high: number; source: 'coingecko' | 'fixture'; how: string }

export const bandKey = (mint: string, ts: number) => `${mint}:${Math.floor(ts / 3600) * 3600}`;
const fixtureBands = (recorded as { bands: Record<string, PriceBand> }).bands;

export function agrees(priceUsd: number, band: Pick<PriceBand, 'low' | 'high'>, bandPct = HISTORY_BAND_PCT): boolean {
  const b = bandPct / 100;
  return priceUsd >= band.low * (1 - b) && priceUsd <= band.high * (1 + b);
}

function fromFixture(mint: string, ts: number): PriceBand | undefined {
  const f = fixtureBands[bandKey(mint, ts)];
  return f ? { ...f, source: 'fixture' } : undefined;
}

/** CoinGecko's USD price range for `mint` in the hour around `ts` (the candle holding ts and its neighbours). */
export async function coingeckoBandAt(a: { mint: string; ts: number; poolAddress?: string }): Promise<PriceBand | undefined> {
  if (a.mint === USDC_MINT) return { low: 1, high: 1, source: 'coingecko', how: 'USDC is the unit' };
  const hour = Math.floor(a.ts / 3600) * 3600;
  const fx = fromFixture(a.mint, a.ts);
  try {
    if (a.poolAddress) {
      const r = await cgGet<OhlcvResponse>({
        kind: 'onchain',
        path: `/networks/solana/pools/${a.poolAddress}/ohlcv/hour?aggregate=1&before_timestamp=${hour + 7200}&limit=3&currency=usd&token=${a.mint}`,
        ttlMs: TTL.history,
        fixture: fx ? () => ({ data: { data: { attributes: { ohlcv_list: [[hour, fx.low, fx.high, fx.low, fx.high, 0]] } } }, fetchedAt: hour }) : undefined,
      });
      const c = (r.data.data?.attributes?.ohlcv_list ?? []).filter((k) => k[0] >= hour - 3600 && k[0] <= hour + 3600);
      if (c.length) {
        return { low: Math.min(...c.map((k) => k[3])), high: Math.max(...c.map((k) => k[2])), source: r.source, how: `pool ${a.poolAddress.slice(0, 6)}… hourly OHLCV` };
      }
    }
    const id = [...PRESETS, ...SHELF_EXTRAS].find((p) => p.mint === a.mint)?.coingeckoId;
    if (id) {
      const r = await cgGet<{ prices: Array<[number, number]> }>({
        kind: 'cg',
        path: `/coins/${id}/market_chart/range?vs_currency=usd&from=${hour - 3600}&to=${hour + 7200}`,
        ttlMs: TTL.history,
        fixture: fx ? () => ({ data: { prices: [[hour * 1000, fx.low], [hour * 1000, fx.high]] }, fetchedAt: hour }) : undefined,
      });
      const p = r.data.prices.map((x) => x[1]);
      if (p.length) return { low: Math.min(...p), high: Math.max(...p), source: r.source, how: `/coins/${id}/market_chart/range` };
    }
  } catch {
    // fall through to the fixture
  }
  return fx;
}
