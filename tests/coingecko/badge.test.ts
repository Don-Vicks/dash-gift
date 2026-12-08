import { beforeEach, describe, expect, it } from 'vitest';
import { clearCache } from '@/lib/coingecko/client';
import { getBadge } from '@/lib/coingecko/badge';
import { DEMO_FAKES, PRESETS, USDC_MINT } from '@/lib/solana/constants';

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
