import { describe, expect, it } from 'vitest';
import { classifyEmptyGift } from '@/lib/solana/gift-history';

const GIFT = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const OTHER = 'So11111111111111111111111111111111111111112';
const memo = (pk: string) => { const m = `dash:v1:${pk}:1234:214.5:1781136000:`; return `[${m.length}] ${m}`; };

describe('why an empty gift is empty', () => {
  it('no successful txs: never funded', () => {
    expect(classifyEmptyGift(GIFT, [])).toBe('never-funded');
    expect(classifyEmptyGift(GIFT, [{ memo: null, err: { x: 1 } }])).toBe('never-funded');
  });
  it('a claim memo for this key: opened', () => {
    expect(classifyEmptyGift(GIFT, [{ memo: memo(GIFT), err: null }, { memo: null, err: null }])).toBe('opened');
  });
  it('funded then emptied without a claim memo (or a failed claim, or another key\'s memo): taken back', () => {
    expect(classifyEmptyGift(GIFT, [{ memo: null, err: null }, { memo: null, err: null }])).toBe('taken-back');
    expect(classifyEmptyGift(GIFT, [{ memo: memo(GIFT), err: { x: 1 } }, { memo: null, err: null }])).toBe('taken-back');
    expect(classifyEmptyGift(GIFT, [{ memo: memo(OTHER), err: null }])).toBe('taken-back');
  });
});
