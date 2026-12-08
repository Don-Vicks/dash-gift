// Without a key, coins (SOL, PAXG, USDY) are priced live through the keyless onchain endpoint, not the dated
// /coins/markets fixture; the price and the naira rate carry their own source labels.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache, fixtures } from '@/lib/coingecko/client';
import { getPickQuotes } from '@/lib/coingecko/quotes';
import { WSOL_MINT } from '@/lib/solana/constants';
import { findPick } from '@/lib/solana/picks';

const saved = { ...process.env };
beforeEach(() => { clearCache(); delete process.env.COINGECKO_API_KEY; delete process.env.COINGECKO_OFFLINE; });
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); clearCache(); });

const PAXG = findPick('paxg')!.mint;

/** GeckoTerminal answers token_price with the given prices; every other onchain call fails (pools, candles). */
function stubOnchain(prices: Record<string, string>) {
  const f = vi.fn(async (url: string) => {
    if (String(url).includes('/simple/networks/solana/token_price/')) {
      return new Response(JSON.stringify({ data: { attributes: { token_prices: prices } } }), { status: 200 });
    }
    throw new Error('not stubbed');
  });
  vi.stubGlobal('fetch', f);
  return f;
}

describe('keyless quotes', () => {
  it('prices SOL and PAXG live onchain, and labels the price live and the naira rate fixture', async () => {
    const f = stubOnchain({ [WSOL_MINT]: '61.25', [PAXG]: '3700.5' });
    const qs = await getPickQuotes(['sol', 'paxg']);
    const priceCall = f.mock.calls.map((c) => String(c[0])).find((u) => u.includes('/token_price/'))!;
    expect(priceCall).toContain(WSOL_MINT);
    expect(priceCall).toContain(PAXG);
    const sol = qs.find((q) => q.pickId === 'sol')!;
    expect(sol.priceUsd).toBe(61.25);
    expect(sol.priceSource).toBe('coingecko');
    expect(sol.rateSource).toBe('fixture');
    expect(sol.rateTs).toBe(fixtures.simplePrice.fetchedAt);
    expect(sol.source).toBe('fixture'); // real claims still need both live
    expect(qs.find((q) => q.pickId === 'paxg')!.priceUsd).toBe(3700.5);
  });

  it('falls back to the dated markets row when the onchain call fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const [sol] = await getPickQuotes(['sol']);
    const row = (fixtures.markets.data as { id: string; current_price: number }[]).find((r) => r.id === 'solana')!;
    expect(sol.priceUsd).toBe(row.current_price);
    expect(sol.priceSource).toBe('fixture');
  });

  it('offline: never touches the network and keeps the markets row', async () => {
    process.env.COINGECKO_OFFLINE = '1';
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const [sol] = await getPickQuotes(['sol']);
    expect(f).not.toHaveBeenCalled();
    expect(sol.priceSource).toBe('fixture');
  });
});
