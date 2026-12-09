import { describe, expect, it } from 'vitest';
import { ALL_PICKS, FIRST_PICKS, findPick, qtyWords, usMarketOpen, words } from '@/lib/client/picks';

describe('qtyWords', () => {
  it('shows dollars with cents', () => {
    const usdc = findPick('usdc')!;
    expect(qtyWords(usdc, '14.8', 14.8)).toBe('$14.80');
    expect(qtyWords(usdc, '1.2k', 1234.5)).toBe('$1,234.50');
  });
  it('keeps other picks as count and unit', () => {
    expect(qtyWords(findPick('aaplx')!, '0.0406', 0.0406)).toBe('0.0406 shares');
  });
});

describe('usMarketOpen', () => {
  it('is open on a weekday afternoon in New York, winter and summer', () => {
    expect(usMarketOpen(new Date('2026-12-08T15:00:00Z'))).toBe(true); // Tue 10:00 EST
    expect(usMarketOpen(new Date('2026-07-07T13:45:00Z'))).toBe(true); // Tue 9:45 EDT
  });
  it('is closed before 9:30, from 4pm, and at weekends', () => {
    expect(usMarketOpen(new Date('2026-12-08T14:29:00Z'))).toBe(false); // Tue 9:29 EST
    expect(usMarketOpen(new Date('2026-12-08T21:00:00Z'))).toBe(false); // Tue 16:00 EST
    expect(usMarketOpen(new Date('2026-12-12T17:00:00Z'))).toBe(false); // Saturday
    expect(usMarketOpen(new Date('2026-12-13T17:00:00Z'))).toBe(false); // Sunday
  });
});

describe('steady words', () => {
  it('says Dollars follow the US dollar and Solana coin moves a lot', () => {
    expect(words(findPick('usdc')!).steady).toBe('Follows the US dollar');
    expect(words(findPick('sol')!).steady).toBe('Goes up and down a lot');
  });
});

describe('first picks', () => {
  // The landing page's phone shows these four, in this order; /demo must open the same way.
  it('opens with dollars, Solana coin, Apple shares and gold, in that order', () => {
    const first = ALL_PICKS.filter((p) => FIRST_PICKS.includes(p.id)).map((p) => words(p).card);
    expect(first).toEqual(['Dollars (digital)', 'Solana coin', 'Apple shares (digital)', 'Gold (share-backed)']);
  });
});
