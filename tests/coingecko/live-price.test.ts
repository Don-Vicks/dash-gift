// A real claim or cash-out prices its floor only from a live, fresh CoinGecko price; demo and scripts keep fixtures.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '@/lib/coingecko/client';
import { ClaimError } from '@/lib/solana/claim';
import { assertLiveQuote, findPick, getQuoteForPick, PRICE_STALE_TEXT } from '@/lib/solana/picks';

const saved = { ...process.env };
beforeEach(() => {
  clearCache();
  process.env.COINGECKO_OFFLINE = '1';
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline test: no network')));
});
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); clearCache(); });

const pick = (id: string) => { const p = findPick(id); if (!p) throw new Error(`no pick ${id}`); return p; };

describe('getQuoteForPick requireLive', () => {
  it.each(['sol', 'aaplx'])('refuses a saved (fixture) price for %s with PRICE_STALE', async (id) => {
    const err = await getQuoteForPick(pick(id), { requireLive: true }).catch((e) => e);
    expect(err).toBeInstanceOf(ClaimError);
    expect((err as ClaimError).code).toBe('PRICE_STALE');
    expect((err as ClaimError).message).toBe(PRICE_STALE_TEXT);
  });

  it('lets USDC through: dollars into dollars needs no market price', async () => {
    const q = await getQuoteForPick(pick('usdc'), { requireLive: true });
    expect(q.priceUsd).toBeGreaterThan(0);
  });

  it('without requireLive (demo, scripts) the saved price still works', async () => {
    const q = await getQuoteForPick(pick('sol'));
    expect(q.source).toBe('fixture');
    expect(q.priceUsd).toBeGreaterThan(0);
  });
});

describe('assertLiveQuote', () => {
  const now = 1_800_000_000;
  it('passes a CoinGecko price up to 90 s old', () => {
    expect(() => assertLiveQuote({ source: 'coingecko', ts: now - 90 }, undefined, now)).not.toThrow();
  });
  it('refuses a CoinGecko price older than 90 s', () => {
    expect(() => assertLiveQuote({ source: 'coingecko', ts: now - 91 }, undefined, now)).toThrow(PRICE_STALE_TEXT);
  });
  it('refuses a fixture even when its timestamp is fresh', () => {
    expect(() => assertLiveQuote({ source: 'fixture', ts: now }, undefined, now)).toThrow(PRICE_STALE_TEXT);
  });
});
