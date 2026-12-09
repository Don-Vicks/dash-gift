// Server-only CoinGecko fetch wrapper. Import from route handlers and server code only:
// it reads COINGECKO_API_KEY, which must never reach the browser bundle.
//
// Modes
//   key + COINGECKO_PLAN=pro   -> pro-api.coingecko.com, header x-cg-pro-api-key (default plan: demo)
//   key + COINGECKO_PLAN=demo  -> api.coingecko.com,     header x-cg-demo-api-key
//   no key                     -> committed fixtures for /simple, /coins; onchain calls try
//                                 GeckoTerminal's public API, then fall back to fixtures.
//   COINGECKO_OFFLINE=1        -> fixtures only, never touches the network.
// Any live failure (network, 429, 5xx) falls back to the fixture when one exists.
// Cache: at most CACHE_MAX entries (least recently used go first); one request per key at a time; failures are
// remembered for Retry-After (capped at 60 s) or 10 s, and a 429's Retry-After pauses live calls to that host.
import simplePrice from './fixtures/simple-price.json';
import markets from './fixtures/markets.json';
import tickersLuno from './fixtures/tickers-luno.json';
import tokenInfo from './fixtures/token-info.json';
import tokenPools from './fixtures/token-pools.json';
import tokenPrices from './fixtures/token-prices.json';
import history from './fixtures/history.json';

export type Source = 'coingecko' | 'fixture';
export interface Fetched<T> { data: T; source: Source; ts: number }

export const TTL = { rates: 60_000, prices: 15_000, info: 600_000, history: 3_600_000 } as const;

const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const DEMO_BASE = 'https://api.coingecko.com/api/v3';
export const GECKOTERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';

/** Where a request goes: 'cg' = CoinGecko v3 path; 'onchain' = path under /onchain (GeckoTerminal shape). */
export type Kind = 'cg' | 'onchain';

export interface FixtureFiles {
  simplePrice: typeof simplePrice;
  markets: typeof markets;
  tickersLuno: typeof tickersLuno;
  tokenInfo: typeof tokenInfo;
  tokenPools: typeof tokenPools;
  tokenPrices: typeof tokenPrices;
  history: typeof history;
}
export const fixtures: FixtureFiles = { simplePrice, markets, tickersLuno, tokenInfo, tokenPools, tokenPrices, history };

export function hasKey(): boolean {
  return Boolean(process.env.COINGECKO_API_KEY);
}
export function isOffline(): boolean {
  return process.env.COINGECKO_OFFLINE === '1';
}

interface Target { url: string; headers: Record<string, string>; keyed: boolean }

function target(kind: Kind, path: string): Target {
  const key = process.env.COINGECKO_API_KEY;
  const rel = kind === 'onchain' ? `/onchain${path}` : path;
  if (key) {
    const pro = (process.env.COINGECKO_PLAN ?? 'demo').toLowerCase() === 'pro';
    return {
      url: (pro ? PRO_BASE : DEMO_BASE) + rel,
      headers: { accept: 'application/json', [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: key },
      keyed: true,
    };
  }
  return { url: GECKOTERMINAL_BASE + path, headers: { accept: 'application/json;version=20230302' }, keyed: false };
}

/** CoinGecko answered with an error status. 404 means it has no record; anything else means no real answer. */
export class CgHttpError extends Error {
  constructor(readonly status: number) { super(`CoinGecko ${status}`); this.name = 'CgHttpError'; }
}
/** We did not ask CoinGecko (offline, or a keyless v3 path) and there is no saved copy: the fixtures are the record. */
export class CgNoFixtureError extends Error {
  constructor(path: string) { super(`No fixture for ${path}`); this.name = 'CgNoFixtureError'; }
}
/**
 * True when CoinGecko did not answer (rate limit, server error, timeout, network): a gap, not "no record".
 * Only a 404, or a missing fixture when we never ask live, means CoinGecko has no record of the thing.
 */
export function cgDidNotAnswer(err: unknown): boolean {
  if (err instanceof CgNoFixtureError) return false;
  if (err instanceof CgHttpError) return err.status !== 404;
  return true;
}

/** Most entries kept; the oldest-used go first. Pasted coins would otherwise grow the cache for the life of the server. */
export const CACHE_MAX = 500;
/** How long a failed answer (no fixture) is remembered when CoinGecko gives no Retry-After. */
export const FAIL_TTL_MS = 10_000;
/** Longest wait we take from a Retry-After header, so one odd header can't switch live data off for long. */
const RETRY_AFTER_MAX_MS = 60_000;

type Entry = { exp: number; value: Fetched<unknown> } | { exp: number; error: unknown };
const cache = new Map<string, Entry>();
/** Misses already being fetched: callers asking for the same thing share one request. */
const pending = new Map<string, Promise<Fetched<unknown>>>();
/** Per API host: no live calls before this time (set by a 429 with Retry-After). */
const backoffUntil = new Map<string, number>();

export function clearCache(): void { cache.clear(); pending.clear(); backoffUntil.clear(); }
/** Entries held now (for tests). */
export function cacheSize(): number { return cache.size; }

function cacheGet(ck: string): Entry | undefined {
  const e = cache.get(ck);
  if (!e) return undefined;
  if (e.exp <= Date.now()) { cache.delete(ck); return undefined; }
  cache.delete(ck); cache.set(ck, e); // most recently used goes to the back
  return e;
}
function cacheSet(ck: string, e: Entry): void {
  cache.delete(ck);
  cache.set(ck, e);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

/** Retry-After as milliseconds from now: delta-seconds or an HTTP date. Undefined when absent or unreadable. */
export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const v = header.trim();
  const ms = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now;
  if (!Number.isFinite(ms) || ms < 0) return undefined;
  return Math.min(ms, RETRY_AFTER_MAX_MS);
}

export interface GetOpts<T> {
  kind: Kind;
  path: string;                 // e.g. '/simple/price?ids=usd-coin&vs_currencies=ngn' or '/networks/solana/tokens/<addr>/info'
  ttlMs: number;
  /** Fixture lookup. Return undefined when there is none. fetchedAt is unix seconds. */
  fixture?: () => { data: T; fetchedAt: number } | undefined;
}

/**
 * Cached GET with fixture fallback. Throws only when live fails and no fixture exists.
 * Concurrent misses share one request. A failure is remembered briefly (Retry-After when CoinGecko sends one,
 * else FAIL_TTL_MS), so a rate limit doesn't turn every page view into another call; a 429's Retry-After also
 * holds back every other call to that host until it passes.
 */
export async function cgGet<T>(opts: GetOpts<T>): Promise<Fetched<T>> {
  const ck = `${opts.kind}:${process.env.COINGECKO_API_KEY ? 'k' : 'n'}:${opts.path}`;
  const hit = cacheGet(ck);
  if (hit) {
    if ('error' in hit) throw hit.error;
    return hit.value as Fetched<T>;
  }
  const inflight = pending.get(ck);
  if (inflight) return inflight as Promise<Fetched<T>>;

  const p = load(ck, opts).finally(() => pending.delete(ck));
  pending.set(ck, p as Promise<Fetched<unknown>>);
  return p;
}

async function load<T>(ck: string, opts: GetOpts<T>): Promise<Fetched<T>> {
  const fx = (): Fetched<T> | undefined => {
    const f = opts.fixture?.();
    return f ? { data: f.data, source: 'fixture', ts: f.fetchedAt } : undefined;
  };
  const remember = (v: Fetched<T>) => { cacheSet(ck, { exp: Date.now() + opts.ttlMs, value: v }); return v; };

  // CoinGecko v3 (non-onchain) endpoints need a key; keyless or offline serves fixtures.
  const live = !isOffline() && (opts.kind === 'onchain' || hasKey());
  if (!live) {
    const f = fx();
    if (f) return remember(f);
    throw new CgNoFixtureError(opts.path);
  }

  const t = target(opts.kind, opts.path);
  const host = new URL(t.url).host;
  let waitMs: number | undefined;
  try {
    const until = backoffUntil.get(host) ?? 0;
    if (until > Date.now()) { waitMs = until - Date.now(); throw new CgHttpError(429); }
    const res = await fetch(t.url, { headers: t.headers, signal: AbortSignal.timeout(6000), cache: 'no-store' });
    if (!res.ok) {
      waitMs = retryAfterMs(res.headers.get('retry-after'));
      if (res.status === 429 && waitMs) backoffUntil.set(host, Date.now() + waitMs);
      throw new CgHttpError(res.status);
    }
    const data = (await res.json()) as T;
    return remember({ data, source: 'coingecko', ts: Math.floor(Date.now() / 1000) });
  } catch (err) {
    // Short-lived so we retry live soon, but don't hammer a failing API.
    const exp = Date.now() + (waitMs ?? Math.min(opts.ttlMs, FAIL_TTL_MS));
    const f = fx();
    if (f) { cacheSet(ck, { exp, value: f }); return f; }
    cacheSet(ck, { exp, error: err });
    throw err;
  }
}
