import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_MAX, CgHttpError, cacheSize, cgGet, clearCache, retryAfterMs } from '@/lib/coingecko/client';
import { getNairaRates } from '@/lib/coingecko/rates';
import { getTokenInfo } from '@/lib/coingecko/tokens';
import { USDC_MINT } from '@/lib/solana/constants';

const saved = { ...process.env };
beforeEach(() => { clearCache(); delete process.env.COINGECKO_OFFLINE; delete process.env.COINGECKO_PLAN; });
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); });

describe('client', () => {
  it('no key: v3 endpoints use fixtures and never touch the network', async () => {
    delete process.env.COINGECKO_API_KEY;
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const r = await getNairaRates();
    expect(r.source).toBe('fixture');
    expect(f).not.toHaveBeenCalled();
  });

  it('no key: onchain goes to GeckoTerminal, and falls back to fixtures when it fails', async () => {
    delete process.env.COINGECKO_API_KEY;
    const f = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', f);
    const info = await getTokenInfo(USDC_MINT);
    expect(String(f.mock.calls[0][0])).toContain('api.geckoterminal.com/api/v2/networks/solana/tokens/');
    expect(info.source).toBe('fixture');
    expect(info.data.data.attributes.address).toBe(USDC_MINT);
  });

  it('demo key: right base URL and header, source coingecko, and cached', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    process.env.COINGECKO_PLAN = 'demo';
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', f);
    const opts = { kind: 'cg' as const, path: '/simple/price?ids=x', ttlMs: 60_000 };
    const a = await cgGet<{ ok: number }>(opts);
    await cgGet(opts);
    expect(a.source).toBe('coingecko');
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.coingecko.com/api/v3/simple/price?ids=x');
    expect((init as RequestInit).headers).toMatchObject({ 'x-cg-demo-api-key': 'test-key' });
  });

  it('pro key: pro base, pro header, onchain under /onchain', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    process.env.COINGECKO_PLAN = 'pro';
    const f = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', f);
    await cgGet({ kind: 'onchain', path: '/networks/solana/tokens/abc/info', ttlMs: 1000 });
    expect(f.mock.calls[0][0]).toBe('https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/abc/info');
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({ 'x-cg-pro-api-key': 'test-key' });
  });

  it('live 429 with a key falls back to the fixture', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 429 })));
    const r = await getNairaRates();
    expect(r.source).toBe('fixture');
  });

  it('concurrent misses share one request', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    const f = vi.fn().mockImplementation(async () => new Response('{"ok":1}', { status: 200 }));
    vi.stubGlobal('fetch', f);
    const opts = { kind: 'cg' as const, path: '/simple/price?ids=shared', ttlMs: 60_000 };
    const [a, b, c] = await Promise.all([cgGet(opts), cgGet(opts), cgGet(opts)]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  it('a 429 with no fixture is remembered: no second call while it lasts', async () => {
    delete process.env.COINGECKO_API_KEY;
    const f = vi.fn().mockImplementation(async () => new Response('{}', { status: 429 }));
    vi.stubGlobal('fetch', f);
    const opts = { kind: 'onchain' as const, path: '/networks/solana/tokens/nofixture/info', ttlMs: 600_000 };
    await expect(cgGet(opts)).rejects.toBeInstanceOf(CgHttpError);
    await expect(cgGet(opts)).rejects.toMatchObject({ status: 429 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("a 429's Retry-After holds back other calls to the same host", async () => {
    delete process.env.COINGECKO_API_KEY;
    const f = vi.fn().mockImplementation(async () => new Response('{}', { status: 429, headers: { 'retry-after': '30' } }));
    vi.stubGlobal('fetch', f);
    await expect(cgGet({ kind: 'onchain', path: '/networks/solana/tokens/a/info', ttlMs: 1000 })).rejects.toMatchObject({ status: 429 });
    await expect(cgGet({ kind: 'onchain', path: '/networks/solana/tokens/b/info', ttlMs: 1000 })).rejects.toMatchObject({ status: 429 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('a failure is retried live once it has expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      delete process.env.COINGECKO_API_KEY;
      const f = vi.fn()
        .mockResolvedValueOnce(new Response('{}', { status: 503 }))
        .mockResolvedValueOnce(new Response('{"ok":1}', { status: 200 }));
      vi.stubGlobal('fetch', f);
      const opts = { kind: 'onchain' as const, path: '/networks/solana/tokens/c/info', ttlMs: 600_000 };
      await expect(cgGet(opts)).rejects.toMatchObject({ status: 503 });
      vi.setSystemTime(Date.now() + 11_000);
      const r = await cgGet(opts);
      expect(r.source).toBe('coingecko');
      expect(f).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the cache never holds more than CACHE_MAX entries', async () => {
    process.env.COINGECKO_API_KEY = 'test-key';
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response('{}', { status: 200 })));
    for (let i = 0; i < CACHE_MAX + 20; i++) await cgGet({ kind: 'cg', path: `/x?i=${i}`, ttlMs: 60_000 });
    expect(cacheSize()).toBe(CACHE_MAX);
  });

  it('reads Retry-After as seconds or a date, capped at 60 s', () => {
    expect(retryAfterMs(null)).toBeUndefined();
    expect(retryAfterMs('5')).toBe(5000);
    expect(retryAfterMs('9999')).toBe(60_000);
    expect(retryAfterMs(new Date(1_000_000 + 20_000).toUTCString(), 1_000_000)).toBe(20_000);
    expect(retryAfterMs('soon')).toBeUndefined();
  });
});
