// Regenerate the committed fixtures from the public, keyless endpoints:
//   CoinGecko public API (/simple/price, /coins/markets, /coins/tether/tickers, /coins/{id}/market_chart)
//   GeckoTerminal public API (token info, pools, token_price, pool OHLCV)
// Run:  pnpm exec tsx -e "import('./lib/coingecko/fixtures/refresh.ts').then(m => m.refreshFixtures())"
// (No package.json script on purpose: scripts/ belongs to the Solana core builder.)
// Sleeps between calls so the public rate limits are respected (~2.5 s CoinGecko, ~2 s GeckoTerminal).
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_FAKES, PRESETS, SHELF_EXTRAS } from '../../solana/constants';

const CG = 'https://api.coingecko.com/api/v3';
const GT = 'https://api.geckoterminal.com/api/v2';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dir = path.dirname(fileURLToPath(import.meta.url));

async function get<T = any>(base: string, p: string, wait: number): Promise<T | undefined> {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(attempt === 0 ? wait : 20_000 * attempt); // back off on 429
    const res = await fetch(base + p, { headers: { accept: 'application/json;version=20230302' } });
    if (res.ok) return (await res.json()) as T;
    if (res.status !== 429) { console.warn(`skip ${p} -> ${res.status}`); return undefined; }
  }
  console.warn(`skip ${p} -> rate limited`);
  return undefined;
}
const cg = <T = any>(p: string) => get<T>(CG, p, 2500);
const gt = <T = any>(p: string) => get<T>(GT, p, 2000);
async function save(name: string, data: unknown, fetchedAt: number) {
  await writeFile(path.join(dir, name), JSON.stringify({ fetchedAt, data }, null, 1) + '\n');
  console.log('wrote', name);
}

export async function refreshFixtures(): Promise<void> {
  await mkdir(dir, { recursive: true });
  const now = () => Math.floor(Date.now() / 1000);
  const picks = [...PRESETS, ...SHELF_EXTRAS];
  const cgIds = picks.map((p) => p.coingeckoId).filter((x): x is string => !!x);
  const mints = [...new Set([...picks.map((p) => p.mint), DEMO_FAKES.fakePaxg])];

  // ---- CoinGecko v3 ----
  const sp = await cg('/simple/price?ids=usd-coin&vs_currencies=ngn');
  if (sp) await save('simple-price.json', sp, now());
  const referenceNgn: number = sp?.['usd-coin']?.ngn ?? 0;

  const mk = await cg(`/coins/markets?vs_currency=usd&ids=${cgIds.join(',')}&sparkline=true&price_change_percentage=7d`);
  if (mk) {
    await save('markets.json', mk.map((r: any) => ({
      id: r.id, symbol: r.symbol, current_price: r.current_price,
      price_change_percentage_7d_in_currency: r.price_change_percentage_7d_in_currency,
      sparkline_in_7d: { price: downsample(r.sparkline_in_7d?.price ?? [], 42) },
    })), now());
  }

  const tk = await cg('/coins/tether/tickers?exchange_ids=luno');
  if (tk) {
    await save('tickers-luno.json', {
      tickers: (tk.tickers ?? []).filter((t: any) => t.target === 'NGN').map((t: any) => ({
        base: t.base, target: t.target, last: t.last, market: { identifier: t.market?.identifier }, timestamp: t.timestamp,
      })),
    }, now());
  }

  // ---- GeckoTerminal (same shapes as CoinGecko /onchain) ----
  const info: Record<string, unknown> = {};
  const pools: Record<string, unknown> = {};
  for (const m of mints) {
    const i = await gt(`/networks/solana/tokens/${m}/info`);
    if (i?.data?.attributes) {
      const a = i.data.attributes;
      info[m] = { data: { attributes: {
        address: a.address, name: a.name, symbol: a.symbol, coingecko_coin_id: a.coingecko_coin_id,
        gt_score: a.gt_score, gt_verified: a.gt_verified, holders: { count: a.holders?.count, distribution_percentage: { top_10: a.holders?.distribution_percentage?.top_10 } },
        mint_authority: a.mint_authority, freeze_authority: a.freeze_authority, is_honeypot: a.is_honeypot,
      } } };
    }
    const p = await gt(`/networks/solana/tokens/${m}/pools`);
    if (p?.data) {
      pools[m] = { data: p.data.slice(0, 3).map((x: any) => ({ attributes: {
        address: x.attributes.address, name: x.attributes.name, pool_created_at: x.attributes.pool_created_at,
        token_price_usd: x.attributes.token_price_usd, reserve_in_usd: x.attributes.reserve_in_usd,
        volume_usd: { h24: x.attributes.volume_usd?.h24 },
      } })) };
    }
  }
  await save('token-info.json', info, now());
  await save('token-pools.json', pools, now());

  const px = await gt(`/simple/networks/solana/token_price/${mints.join(',')}`);
  if (px) await save('token-prices.json', px.data.attributes.token_prices, now());

  // ---- 180-day naira history per pick, weekly points ----
  const series: Record<string, Array<[number, number]>> = {};
  for (const p of picks) {
    let pts: Array<[number, number]> | undefined;
    if (p.coingeckoId) {
      const h = await cg(`/coins/${p.coingeckoId}/market_chart?vs_currency=ngn&days=180`);
      pts = h?.prices?.map(([ms, v]: [number, number]) => [Math.floor(ms / 1000), v]);
    } else {
      const pool = (pools[p.mint] as any)?.data?.[0]?.attributes?.address;
      const o = pool ? await gt(`/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&limit=180&currency=usd`) : undefined;
      pts = o?.data?.attributes?.ohlcv_list?.map((c: number[]) => [c[0], c[4] * referenceNgn]);
    }
    if (pts?.length) series[p.id] = weekly(pts.sort((a, b) => a[0] - b[0]));
  }
  await save('history.json', series, now());
}

function downsample(a: number[], n: number): number[] {
  if (a.length <= n) return a;
  const step = (a.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => a[Math.round(i * step)]);
}
/** Every 7th point, always keeping the latest. */
function weekly(p: Array<[number, number]>): Array<[number, number]> {
  const out = p.filter((_, i) => (p.length - 1 - i) % 7 === 0);
  return out.map(([t, v]) => [t, Math.round(v * 1e6) / 1e6]);
}
