// Display-only number formatting, per brand.md "Numbers and naira". Maths stays in raw units elsewhere.
import type { NairaRates, PickQuote } from '@/lib/types';

const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const two = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const one = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ok = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

/** Null / loading placeholder. Never NaN, ₦0 or blank. */
export const DASHES = '--';

/** Avoid "-0" after rounding. */
const clean = (n: number) => (Object.is(n, -0) || n === 0 ? 0 : n);

/** "₦20,000": ₦ prefix, no space, comma thousands, no kobo. */
export function formatNaira(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  const r = clean(Math.round(n));
  return (r < 0 ? '-₦' : '₦') + int.format(Math.abs(r));
}

/**
 * Promise floor: always rounded DOWN to the nearest ₦100, so the shown floor is never above the asserted one.
 * No upward nudge: the claim floor is rounded up with a cushion (lib/solana/floor.ts), so a ₦20,000 gift's
 * floor is a little over ₦19,700 and shows ₦19,700 without one.
 */
export function floorNaira100(n: number): number {
  return clean(Math.floor(n / 100) * 100);
}

/** "at least ₦19,700" */
export function formatMinimum(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  return `at least ${formatNaira(floorNaira100(n))}`;
}

/**
 * The digital dollars (USDC) promise, word for word the same on the Promise screen and the Receipt. No swap, so
 * there is no 1.5% buffer to explain; `floorUi` is the asserted dollar amount from the plan.
 * "the full $14.75 in digital dollars, no swap"
 */
function dollarsBasis(floorUi?: number | null): string {
  return `the full ${ok(floorUi) ? formatUsd(floorUi) : 'amount'} in digital dollars, no swap`;
}

/** Why the floor is what it is: the one wording used wherever the promise is stated. */
export function promiseBasis(pickId: string, floorUi?: number | null): string {
  if (pickId === 'usdc') return dollarsBasis(floorUi);
  return 'prices move a little every second, so we promise a bit under today’s CoinGecko price (1.5% less, rounded down to ₦100)';
}

/**
 * Inline form for sentences that already say "we promised": one pair of brackets, no "so we promise" echo.
 * "at least ₦19,700 (today’s CoinGecko price less 1.5%, rounded down to ₦100)"
 */
export function formatPromise(n: number | null | undefined, pickId: string, floorUi?: number | null): string {
  if (!ok(n)) return DASHES;
  const basis = pickId === 'usdc' ? dollarsBasis(floorUi) : 'today’s CoinGecko price less 1.5%, rounded down to ₦100';
  return `${formatMinimum(n)} (${basis})`;
}

/** Receipt value: exact received value rounded to the nearest ₦10 ("₦20,140"). */
export function formatNairaReceived(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  return formatNaira(Math.round(n / 10) * 10);
}

/** Per-unit price on choice cards: full with commas, abbreviated only from ₦1M ("₦4.2M"). */
export function formatNairaPrice(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  if (Math.abs(n) >= 1_000_000_000) return `₦${one.format(n / 1_000_000_000)}B`;
  if (Math.abs(n) >= 1_000_000) return `₦${one.format(n / 1_000_000)}M`;
  return formatNaira(n);
}

/** Rates only get two decimals: "₦1,355.63". */
export function formatRate(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  return `₦${two.format(n)}`;
}

/** "$14.75" (sender side only). */
export function formatUsd(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  return `$${two.format(clean(n))}`;
}

/** Share held by the top 10 wallets: "over 99.9" rather than a rounded "100", which would not be literally true. */
export const top10Words = (pct: number) => (pct >= 99.95 ? 'over 99.9' : pct.toFixed(1).replace(/\.0$/, ''));

/** Big dollar sums in short form: "$409M", "$171k", "$2.5B", "$950". */
export function formatUsdShort(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const short = (v: number, unit: string) => `${sign}$${v >= 100 ? int.format(v) : one.format(v).replace(/\.0$/, '')}${unit}`;
  // Step up a unit where rounding would reach 1,000 ("$1M", never "$1,000k").
  if (a >= 999.5e6) return short(a / 1e9, 'B');
  if (a >= 999.5e3) return short(a / 1e6, 'M');
  if (a >= 999.5) return short(a / 1e3, 'k');
  return `${sign}$${int.format(a)}`;
}

export type PctDir = 'up' | 'down' | 'flat';
/** Signed percent with an arrow, one decimal: "▲ 2.4%", "▼ 1.1%", "0.0%". The arrow carries the meaning, not colour alone. */
export function formatPct(p: number | null | undefined): { text: string; dir: PctDir } {
  if (!ok(p)) return { text: DASHES, dir: 'flat' };
  const r = Math.round(p * 10) / 10;
  if (r > 0) return { text: `▲ ${one.format(r)}%`, dir: 'up' };
  if (r < 0) return { text: `▼ ${one.format(Math.abs(r))}%`, dir: 'down' };
  return { text: '0.0%', dir: 'flat' };
}

/** Token quantities: at least 3 significant digits, max 6 decimals, never scientific, never -0. */
export function formatQty(n: number | null | undefined): string {
  if (!ok(n)) return DASHES;
  const v = clean(n);
  if (v === 0) return '0';
  const abs = Math.abs(v);
  const intDigits = abs >= 1 ? Math.floor(Math.log10(abs)) + 1 : 0;
  let decimals: number;
  if (abs >= 1) decimals = Math.max(0, 3 - intDigits);
  else decimals = Math.min(6, -Math.floor(Math.log10(abs)) + 2);
  const s = new Intl.NumberFormat('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: 0 }).format(v);
  return s === '-0' ? '0' : s;
}

/** "14:02" in West Africa Time, 24 h, no seconds. `ts` in unix seconds or ms. */
export function formatTimeWAT(ts: number | null | undefined): string {
  if (!ok(ts)) return DASHES;
  const ms = ts < 1e12 ? ts * 1000 : ts;
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }).format(ms);
}

/** "12 Dec" in WAT. */
export function formatDateWAT(ts: number | null | undefined): string {
  if (!ok(ts)) return DASHES;
  const ms = ts < 1e12 ? ts * 1000 : ts;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' }).format(ms);
}

/** One piece of CoinGecko data on screen: where it came from and when. `rate` marks the naira rate. */
export type CgPart = { source?: 'coingecko' | 'fixture' | 'none'; ts?: number | null; rate?: boolean };

/** The USD price and the naira rate behind a quote, each with its own source and time. */
export function quoteParts(q: PickQuote | null | undefined): CgPart[] {
  if (!q) return [];
  const price: CgPart = { source: q.priceSource ?? q.source, ts: q.priceTs ?? q.ts };
  return q.rateSource ? [price, { source: q.rateSource, ts: q.rateTs, rate: true }] : [price];
}

export function rateParts(r: NairaRates | null | undefined): CgPart[] {
  return r ? [{ source: r.source, ts: r.ts, rate: true }] : [];
}

/**
 * What follows "Data by CoinGecko API": the time of the oldest live data, so prices never look fresher than they are,
 * and the date of any recorded (fixture) data, so saved prices never pass for live ones. '' when no time is known.
 */
export function cgStamp(parts: CgPart[]): string {
  const live: number[] = []; const recPrice: number[] = []; const recRate: number[] = [];
  for (const p of parts) {
    if (!ok(p.ts) || !p.source || p.source === 'none') continue;
    if (p.source === 'coingecko') live.push(p.ts);
    else (p.rate ? recRate : recPrice).push(p.ts);
  }
  const at = (ts: number) => `${formatDateWAT(ts)}, ${formatTimeWAT(ts)} WAT`;
  if (recPrice.length) return ` · recorded prices from ${at(Math.min(...recPrice, ...recRate))}, not live`;
  const now = live.length ? ` · ${formatTimeWAT(Math.min(...live))} WAT` : '';
  return recRate.length ? `${now} · naira rate recorded ${at(Math.min(...recRate))}` : now;
}

/** Screen-reader label for an amount: "20,000 naira". */
export function nairaAria(n: number | null | undefined): string {
  if (!ok(n)) return 'amount loading';
  return `${int.format(Math.round(n))} naira`;
}

/** Shorten an address for the sender's details view only: "7xKX…q9Pa". */
export function shortAddr(a: string): string {
  return a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a;
}

/** The history point closest to `ts` (unix s), if one is within `maxGapS`. Points are per UI token. */
export function priceNgnAt(points: Array<{ ts: number; priceNgn: number }>, ts: number, maxGapS = 2 * 86_400): number | null {
  let best: { ts: number; priceNgn: number } | null = null;
  for (const p of points) if (!best || Math.abs(p.ts - ts) < Math.abs(best.ts - ts)) best = p;
  return best && Math.abs(best.ts - ts) <= maxGapS && best.priceNgn > 0 ? best.priceNgn : null;
}

const SIX_MONTHS_S = 150 * 86_400;   // the series must reach back at least ~5 months to say "6 months ago"

/** "₦20,000 of this 6 months ago would be ₦X today". Null when the history is missing or too short. */
export function sixMonthValue(points: Array<{ ts: number; priceNgn: number }> | undefined, amountNgn: number, nowPriceNgn?: number): number | null {
  if (!points || points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (last.ts - first.ts < SIX_MONTHS_S || !(first.priceNgn > 0)) return null;
  const now = nowPriceNgn && nowPriceNgn > 0 ? nowPriceNgn : last.priceNgn;
  const v = (amountNgn * now) / first.priceNgn;
  return Number.isFinite(v) && v > 0 ? v : null;
}

