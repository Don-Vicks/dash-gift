import { describe, expect, it } from 'vitest';
import { cgStamp, floorNaira100, formatMinimum, formatNaira, formatNairaPrice, formatNairaReceived, formatPct, formatQty, formatRate, formatUsdShort, quoteParts, rateParts, sixMonthValue } from '@/lib/client/format';

describe('formatNaira', () => {
  it('prefixes ₦ with comma thousands and no kobo', () => {
    expect(formatNaira(20000)).toBe('₦20,000');
    expect(formatNaira(19700.4)).toBe('₦19,700');
    expect(formatNaira(1356)).toBe('₦1,356');
  });
  it('never prints NaN, -0 or blank', () => {
    expect(formatNaira(NaN)).toBe('--');
    expect(formatNaira(null)).toBe('--');
    expect(formatNaira(-0.2)).toBe('₦0');
  });
});

describe('promise and receipt rounding', () => {
  it('floors the promise to ₦100, never above the asserted floor', () => {
    expect(floorNaira100(19_799.99)).toBe(19_700);
    expect(formatMinimum(19_799.99)).toBe('at least ₦19,700');
  });
  it('never rounds up, not even by a hair', () => {
    expect(formatMinimum(19_700)).toBe('at least ₦19,700');
    expect(formatMinimum(19_700 - 1e-9)).toBe('at least ₦19,600');
    expect(formatMinimum(19_699.4)).toBe('at least ₦19,600');
    expect(floorNaira100(19_698.5)).toBe(19_600);
  });
  it('rounds the receipt to the nearest ₦10', () => {
    expect(formatNairaReceived(20_136)).toBe('₦20,140');
  });
});

describe('prices, rates, percents, quantities', () => {
  it('abbreviates only from ₦1M', () => {
    expect(formatNairaPrice(496_000)).toBe('₦496,000');
    expect(formatNairaPrice(4_200_000)).toBe('₦4.2M');
  });
  it('rates get two decimals', () => expect(formatRate(1355.63)).toBe('₦1,355.63'));
  it('percents carry an arrow', () => {
    expect(formatPct(2.44).text).toBe('▲ 2.4%');
    expect(formatPct(-1.06).text).toBe('▼ 1.1%');
    expect(formatPct(0.01).text).toBe('0.0%');
  });
  it('quantities keep 3 significant digits, no scientific notation', () => {
    expect(formatQty(0.040612)).toBe('0.0406');
    expect(formatQty(0.000001234)).toBe('0.000001');
    expect(formatQty(186.95)).toBe('187');
  });
});

describe('sixMonthValue', () => {
  const day = 86_400;
  const pts = (first: number, last: number, spanDays = 180) => [{ ts: 0, priceNgn: first }, { ts: spanDays * day, priceNgn: last }];
  it('scales the amount by the price change', () => {
    expect(sixMonthValue(pts(100, 150), 20_000)).toBe(30_000);
    expect(sixMonthValue(pts(100, 150), 20_000, 120)).toBe(24_000);
  });
  it('hides when the series is short or broken', () => {
    expect(sixMonthValue(pts(100, 150, 30), 20_000)).toBeNull();
    expect(sixMonthValue(pts(0, 150), 20_000)).toBeNull();
    expect(sixMonthValue(undefined, 20_000)).toBeNull();
  });
});

import { capFirst, greet, senderName } from '@/lib/client/sender';
describe('sender name fallback', () => {
  it('never says Someone', () => {
    expect(senderName(undefined)).toBe('your friend');
    expect(senderName('  ')).toBe('your friend');
    expect(senderName('Someone')).toBe('your friend');
    expect(senderName(' Ada ')).toBe('Ada');
    expect(capFirst(senderName(''))).toBe('Your friend');
    expect(greet(senderName(''))).toBe('Hi,');
    expect(greet('Ada')).toBe('Hi Ada,');
  });
});

import { formatPromise, promiseBasis } from '@/lib/client/format';
describe('formatPromise', () => {
  it('states the floor and its basis in one wording', () => {
    expect(formatPromise(19_745, 'aaplx')).toBe('at least ₦19,700 (today’s CoinGecko price less 1.5%, rounded down to ₦100)');
    expect(promiseBasis('aaplx')).toBe('prices move a little every second, so we promise a bit under today’s CoinGecko price (1.5% less, rounded down to ₦100)');
  });
  it('reads as one bracket, never brackets inside brackets', () => {
    for (const s of [formatPromise(19_745, 'aaplx'), formatPromise(19_987, 'usdc', 14.75), formatPromise(19_987, 'usdc')]) {
      expect(s.match(/\(/g)?.length).toBe(1);
      expect(s.match(/\)/g)?.length).toBe(1);
    }
  });
  it('never mentions a 1.5% buffer for digital dollars, where there is no swap', () => {
    expect(promiseBasis('usdc', 14.75)).toBe('the full $14.75 in digital dollars, no swap');
    expect(promiseBasis('usdc')).toBe('the full amount in digital dollars, no swap');
    expect(formatPromise(19_987, 'usdc', 14.75)).toBe('at least ₦19,900 (the full $14.75 in digital dollars, no swap)');
    expect(formatPromise(19_987, 'usdc', 14.75)).not.toContain('1.5%');
  });
  it('uses the same dollars wording, with the dollar amount, on the Promise screen and the Receipt', () => {
    expect(formatPromise(19_987, 'usdc', 14.75)).toContain(`(${promiseBasis('usdc', 14.75)})`);
  });
});

describe('cgStamp (what follows "Data by CoinGecko API")', () => {
  // 7 Dec 2026 21:35 UTC = 22:35 WAT; 8 Dec 2026 13:02 UTC = 14:02 WAT
  const rec = Date.UTC(2026, 11, 7, 21, 35) / 1000;
  const now = Date.UTC(2026, 11, 8, 13, 2) / 1000;
  it('shows the oldest live time, so prices never look fresher than they are', () => {
    expect(cgStamp([{ source: 'coingecko', ts: now }, { source: 'coingecko', ts: now - 3600 }])).toBe(' · 13:02 WAT');
  });
  it('says a recorded naira rate is recorded, with its date', () => {
    const q = { pickId: 'aaplx', priceUsd: 1, priceNgn: 1, source: 'fixture' as const, ts: now, priceSource: 'coingecko' as const, priceTs: now, rateSource: 'fixture' as const, rateTs: rec };
    expect(cgStamp(quoteParts(q))).toBe(' · 14:02 WAT · naira rate recorded 7 Dec, 22:35 WAT');
  });
  it('never passes a recorded price off as live', () => {
    expect(cgStamp([{ source: 'coingecko', ts: now }, { source: 'fixture', ts: rec }])).toBe(' · recorded prices from 7 Dec, 22:35 WAT, not live');
    expect(cgStamp(rateParts({ referenceNgnPerUsd: 1500, source: 'fixture', ts: rec }))).toBe(' · naira rate recorded 7 Dec, 22:35 WAT');
  });
  it('shows no time when none is known', () => {
    expect(cgStamp([])).toBe('');
    expect(cgStamp([{ source: 'none', ts: now }, { source: 'coingecko', ts: null }])).toBe('');
  });
});

describe('formatUsdShort', () => {
  it('shortens big sums without false precision', () => {
    expect(formatUsdShort(409_156_343)).toBe('$409M');
    expect(formatUsdShort(171_063)).toBe('$171k');
    expect(formatUsdShort(2_500_000_000)).toBe('$2.5B');
    expect(formatUsdShort(4_000_000)).toBe('$4M');
    expect(formatUsdShort(950)).toBe('$950');
    expect(formatUsdShort(undefined)).toBe('--');
  });

  it('steps up a unit instead of showing 1,000 of the smaller one', () => {
    expect(formatUsdShort(999_950)).toBe('$1M');
    expect(formatUsdShort(999_999_999)).toBe('$1B');
    expect(formatUsdShort(999.7)).toBe('$1k');
    expect(formatUsdShort(999_400)).toBe('$999k');
  });
});
