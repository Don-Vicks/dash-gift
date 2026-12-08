import { describe, expect, it } from 'vitest';
import { floorNaira100, formatMinimum, formatNaira, formatNairaPrice, formatNairaReceived, formatPct, formatQty, formatRate, sixMonthValue } from '@/lib/client/format';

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

import { formatPromise } from '@/lib/client/format';
describe('formatPromise', () => {
  it('states the floor and its basis in one wording', () => {
    expect(formatPromise(19_745)).toBe('at least ₦19,700 (CoinGecko price, less a 1.5% buffer)');
  });
});
