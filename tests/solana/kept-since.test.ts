import { describe, expect, it } from 'vitest';
import { pickClaimMemo, splitRpcMemo } from '@/lib/solana/kept-since';
import { priceNgnAt } from '@/lib/client/format';

const GIFT = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const claimMemo = `dash:v1:${GIFT}:1234:214.5:1781136000:`;

describe('since you got it', () => {
  it('splits the RPC memo field into memos', () => {
    expect(splitRpcMemo(`[${claimMemo.length}] ${claimMemo}; [24] dash:spray:abc:0:Ada`)).toEqual([claimMemo, 'dash:spray:abc:0:Ada']);
    expect(splitRpcMemo(null)).toEqual([]);
  });

  it('takes the oldest successful dash:v1 claim among the signatures (newest first)', () => {
    const sigs = [
      { signature: 'new', memo: null, err: null, blockTime: 1781300000 },
      { signature: 'claim', memo: `[${claimMemo.length}] ${claimMemo}`, err: null, blockTime: 1781136030 },
      { signature: 'failed', memo: `[${claimMemo.length}] ${claimMemo.replace('214.5', '999')}`, err: { x: 1 }, blockTime: 1781136000 },
    ];
    const s = pickClaimMemo(sigs)!;
    expect(s.signature).toBe('claim');
    expect(s.priceUsd).toBe(214.5);
    expect(s.priceTs).toBe(1781136000);
    expect(s.giftPubkey).toBe(GIFT);
    expect(pickClaimMemo([{ signature: 'x', memo: '[5] hello', err: null }])).toBeNull();
  });

  it('finds the history price nearest the claim time, within two days', () => {
    const pts = [{ ts: 100_000, priceNgn: 1 }, { ts: 186_400, priceNgn: 2 }, { ts: 272_800, priceNgn: 3 }];
    expect(priceNgnAt(pts, 190_000)).toBe(2);
    expect(priceNgnAt(pts, 272_800 + 3 * 86_400)).toBeNull();
    expect(priceNgnAt([], 1)).toBeNull();
  });
});
