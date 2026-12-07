import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cgGet, clearCache } from '@/lib/coingecko/client';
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
});
