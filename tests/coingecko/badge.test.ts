import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCache } from '@/lib/coingecko/client';
import { CG_UNAVAILABLE_TEXT, getBadge } from '@/lib/coingecko/badge';
import { DEMO_FAKES, PRESETS, USDC_MINT, WSOL_MINT } from '@/lib/solana/constants';

const AAPLX = PRESETS.find((p) => p.id === 'aaplx')!.mint;

beforeEach(() => {
  delete process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_OFFLINE = '1';
  clearCache();
});

describe('badge from fixtures', () => {
  it('USDC is Tier A and passes with the issuer powers explained', async () => {
    const b = await getBadge(USDC_MINT);
    expect(b.tier).toBe('A');
    expect(['safe', 'explained']).toContain(b.verdict);
    expect(b.source).toBe('fixture');
    expect(b.lines.every((l) => l.ok)).toBe(true);
  });

  it('Solana coin never claims "no one can create more of it" (new SOL goes to stakers)', async () => {
    const b = await getBadge(WSOL_MINT);
    expect(b.tier).toBe('A');
    expect(b.lines.some((l) => /no one can create more/i.test(l.text))).toBe(false);
    expect(b.lines.some((l) => l.text === 'No company can print more of it or freeze it.')).toBe(true);
  });

  it('AAPLx is Tier A, explained, with the freeze line in plain words', async () => {
    const b = await getBadge(AAPLX);
    expect(b.tier).toBe('A');
    expect(b.verdict).toBe('explained');
    expect(b.reasonCodes).toContain('FREEZE_AUTHORITY_LIVE');
    expect(b.lines.some((l) => /freeze this, like a bank can/i.test(l.text))).toBe(true);
  });

  it('the fake PAXG is refused with the right reason codes', async () => {
    const b = await getBadge(DEMO_FAKES.fakePaxg);
    expect(b.tier).toBe('B');
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(expect.arrayContaining(['TOP10_OVER_50', 'FEW_HOLDERS', 'LOOKALIKE_OF_LISTED_COIN']));
    expect(b.lines.some((l) => /a few people own almost all of it/i.test(l.text) && !l.ok)).toBe(true);
    expect(b.reasonCodes.every((c) => /^[A-Z0-9_]+$/.test(c))).toBe(true);
  });

  it("the fake PAXG refusal carries CoinGecko's own numbers", async () => {
    const b = await getBadge(DEMO_FAKES.fakePaxg);
    expect(b.verdict).toBe('refused');
    const bad = b.lines.filter((l) => !l.ok).map((l) => l.text);
    expect(bad).toContain('A few people own almost all of it: the top 10 wallets hold over 99.9%.');
    expect(bad).toContain('Hardly anyone holds this coin: only 17 wallets.');
    expect(b.facts).toMatchObject({ holders: 17, onCoinGecko: false });
    expect(b.facts?.top10Pct).toBeGreaterThan(99.9);
    expect(b.facts?.poolUsd).toBeGreaterThan(400_000_000);
    expect(b.facts?.vol24hUsd).toBeGreaterThan(100_000);
  });

  it('never says "CoinGecko lists it" for a coin with no CoinGecko coin page', async () => {
    const b = await getBadge(DEMO_FAKES.fakePaxg);
    const cg = b.lines.find((l) => l.code === 'NOT_ON_COINGECKO');
    expect(cg?.text).not.toMatch(/lists/i);
  });

  it('an unknown mint is refused, never passed', async () => {
    const b = await getBadge('11111111111111111111111111111112');
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toContain('TOKEN_NOT_FOUND');
  });
});

describe('badge when CoinGecko does not answer', () => {
  // A pasted coin with no saved fixture, asked live (keyless onchain goes to GeckoTerminal).
  const PASTED = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo';
  const readMint = async () => ({ decimals: 6, tokenProgram: 'spl' as const, codes: [] });
  const info = { data: { attributes: {
    address: PASTED, name: 'Pasted', symbol: 'PST', gt_score: 90, coingecko_coin_id: 'pasted',
    mint_authority: 'no', freeze_authority: 'no', holders: { count: 900_000, distribution_percentage: { top_10: '30' } },
  } } };
  const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

  beforeEach(() => { delete process.env.COINGECKO_OFFLINE; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('a 429 is refused as "couldn\'t check", not "no record"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(429)));
    const b = await getBadge(PASTED, { readMint });
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(['CG_UNAVAILABLE']);
    expect(b.lines).toEqual([{ ok: false, code: 'CG_UNAVAILABLE', text: CG_UNAVAILABLE_TEXT }]);
    expect(b.lines[0].text).not.toMatch(/no record/i);
  });

  it('a network failure or a 5xx is refused as CG_UNAVAILABLE', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    expect((await getBadge(PASTED, { readMint })).reasonCodes).toEqual(['CG_UNAVAILABLE']);
    clearCache();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(503)));
    expect((await getBadge(PASTED, { readMint })).reasonCodes).toEqual(['CG_UNAVAILABLE']);
  });

  it('a 404 still means CoinGecko has no record of it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(404)));
    const b = await getBadge(PASTED, { readMint });
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(['TOKEN_NOT_FOUND']);
  });

  it('info answers but pools are rate-limited: refused as CG_UNAVAILABLE, not "too new"', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(String(url).endsWith('/info') ? reply(200, info) : reply(429))));
    const b = await getBadge(PASTED, { readMint });
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(['CG_UNAVAILABLE']);
    expect(b.reasonCodes).not.toContain('POOL_TOO_NEW');
  });

  it('pools rate-limited but the info already shows a problem: refused for that, with no pool blame and no "try again"', async () => {
    const bad = { data: { attributes: { ...info.data.attributes, mint_authority: 'yes' } } };
    vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve(String(url).endsWith('/info') ? reply(200, bad) : reply(429))));
    const b = await getBadge(PASTED, { readMint });
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(['MINT_AUTHORITY_LIVE']);
    expect(b.lines.map((l) => l.code)).not.toContain('POOL_TOO_NEW');
    expect(b.lines.map((l) => l.code)).not.toContain('LOW_LIQUIDITY');
  });

  it('once CoinGecko answers again, the same coin is judged on its own facts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(429)));
      expect((await getBadge(PASTED, { readMint })).reasonCodes).toEqual(['CG_UNAVAILABLE']);
      const pools = { data: [{ attributes: { address: 'pool', pool_created_at: '2023-01-01T00:00:00Z', token_price_usd: '1', reserve_in_usd: '5000000' } }] };
      const live = vi.fn((url: string) => Promise.resolve(reply(200, String(url).endsWith('/info') ? info : pools)));
      vi.stubGlobal('fetch', live);
      // The 429 is remembered for a few seconds, so CoinGecko isn't asked again straight away...
      expect((await getBadge(PASTED, { readMint })).reasonCodes).toEqual(['CG_UNAVAILABLE']);
      expect(live).not.toHaveBeenCalled();
      // ...and once that has passed, the coin is checked again.
      vi.setSystemTime(Date.now() + 11_000);
      const b = await getBadge(PASTED, { readMint });
      expect(b.verdict).toBe('safe');
      expect(b.pick?.label).toBe('Pasted');
    } finally {
      vi.useRealTimers();
    }
  });
});
