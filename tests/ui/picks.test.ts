import { describe, expect, it } from 'vitest';
import { findPick, qtyWords } from '@/lib/client/picks';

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
