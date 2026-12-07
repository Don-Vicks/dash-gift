import { beforeEach, describe, expect, it } from 'vitest';
import { clearCache } from '@/lib/coingecko/client';
import { getNairaRates, pickNgnLast, toNgn } from '@/lib/coingecko/rates';
import { getPickQuote, getPickQuotes } from '@/lib/coingecko/quotes';

beforeEach(() => {
  delete process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_OFFLINE = '1';
  clearCache();
});

describe('naira conversion', () => {
  it('reference rate and Luno street rate come from fixtures', async () => {
    const r = await getNairaRates();
    expect(r.source).toBe('fixture');
    expect(r.referenceNgnPerUsd).toBeGreaterThan(1000);
    expect(r.streetNgnPerUsd).toBeGreaterThan(r.referenceNgnPerUsd);
  });

  it('priceNgn = priceUsd x reference rate', async () => {
    const [rates, q] = await Promise.all([getNairaRates(), getPickQuote('usdc')]);
    expect(q.priceNgn).toBeCloseTo(q.priceUsd * rates.referenceNgnPerUsd, 6);
    expect(q.source).toBe('fixture');
  });

  it('toNgn multiplies', () => expect(toNgn(14.75, 1355.63)).toBeCloseTo(19995.54, 1));

  it('picks the NGN row for Luno', () => {
    expect(pickNgnLast({ tickers: [
      { base: 'USDT', target: 'ZAR', last: 17.5, market: { identifier: 'luno' } },
      { base: 'USDT', target: 'NGN', last: 1464.04, market: { identifier: 'luno' } },
    ] })).toBe(1464.04);
  });

  it('quotes coins (markets) and xStocks (onchain) in one call', async () => {
    const qs = await getPickQuotes(['usdc', 'sol', 'aaplx', 'nope']);
    expect(qs.map((q) => q.pickId)).toEqual(['usdc', 'sol', 'aaplx']);
    const apple = qs.find((q) => q.pickId === 'aaplx')!;
    expect(apple.priceUsd).toBeGreaterThan(0);
    expect(apple.poolAddress).toBeTruthy();
  });
});
