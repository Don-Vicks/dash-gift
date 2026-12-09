// Spray link card (/api/og/spray). The amount comes from the envelope's funding on chain (mocked here), never from
// ?n= in the link. Chain and CoinGecko are mocked for the whole file, so no network calls.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const view = vi.fn();
const rates = vi.fn();
vi.mock('@/lib/solana/spray-state', () => ({ getSprayView: (...a: unknown[]) => view(...a) }));
vi.mock('@/lib/coingecko/rates', () => ({ getNairaRates: () => rates() }));

import { GET } from '@/app/api/og/spray/route';
import { sprayCard, sprayCardNaira } from '@/app/api/og/_lib/amount';
import { sprayCardProps } from '@/app/api/og/_lib/spray';

const ENV = 'H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS';
const u = (p: string) => new Request(`http://localhost${p}`);
// PNGs land in the OS temp folder (OG_OUT to override), next to the other og cards, so you can eyeball them.
const OUT = process.env.OG_OUT || join(tmpdir(), 'dash-og');
async function save(res: Response, name: string) {
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${name}.png`, buf);
  return buf;
}
type St = 'funded' | 'caught' | 'reclaimed' | 'empty';
// 10 shares of $3.333333 each (≈ ₦50,000 at ₦1,500/$).
const shares = (st: St[]) => st.map((status, index) => ({ index, pubkey: `s${index}`, usdcRaw: 3_333_333n, status }));
const found = (st: St[]) => ({ envelope: ENV, n: st.length, found: true, shares: shares(st) });

beforeEach(() => {
  view.mockReset();
  rates.mockReset();
  rates.mockResolvedValue({ referenceNgnPerUsd: 1500, source: 'fixture', ts: 0 });
});

describe('spray card data (from the chain)', () => {
  it('total = every funded share × rate, to the nearest ₦100; left = shares still funded', () => {
    const st: St[] = ['caught', 'caught', 'caught', ...Array<St>(7).fill('funded')];
    expect(sprayCardNaira(found(st), 1500)).toEqual({ total: 50_000, n: 10, left: 7, state: 'open' });
    expect(sprayCardNaira(found(Array<St>(10).fill('caught')), 1500)?.state).toBe('caught');
    expect(sprayCardNaira(found(['reclaimed', 'empty']), 1500)?.state).toBe('ended');
    // Some caught, the rest taken back by the host: ended, not 'All caught!'.
    expect(sprayCardNaira(found([...Array<St>(7).fill('caught'), 'reclaimed', 'reclaimed', 'reclaimed']), 1500)?.state).toBe('ended');
    expect(sprayCardNaira({ found: false, n: 10, shares: [] }, 1500)).toBeUndefined();
    expect(sprayCardNaira({ found: true, n: 10, shares: [] }, 1500)).toBeUndefined();
  });
  it('a bad key never reaches the chain; no rate, an error or a hang gives the generic card', async () => {
    expect(await sprayCard('not-a-key')).toBeUndefined();
    expect(view).not.toHaveBeenCalled();
    view.mockResolvedValue(found(['funded', 'funded']));
    rates.mockRejectedValue(new Error('no rate'));
    expect(await sprayCard(ENV)).toBeUndefined();
    expect(await sprayCard(ENV, { view: () => Promise.reject(new Error('rpc')), ngnPerUsd: async () => 1500 })).toBeUndefined();
    expect(await sprayCard(ENV, { view: () => new Promise(() => undefined), ngnPerUsd: async () => 1500, timeoutMs: 30 })).toBeUndefined();
  });
  it('card text: open, some caught, all caught, ended, generic', () => {
    expect(sprayCardProps({ total: 50_000, n: 10, left: 10, state: 'open' }, 'Victor', '')).toEqual({
      kicker: 'Victor is spraying', amount: '₦50,000', line: '10 shares · first come, first served', sub: undefined, foot: 'Catch a share',
    });
    const some = sprayCardProps({ total: 50_000, n: 10, left: 7, state: 'open' }, '', 'Happy 40th, Tolu!');
    expect(some).toMatchObject({ kicker: 'Your host is spraying', line: '“Happy 40th, Tolu!”', sub: '10 shares · 7 left' });
    expect(sprayCardProps({ total: 50_000, n: 10, left: 0, state: 'caught' }, 'Victor', '').line).toBe('All caught!');
    expect(sprayCardProps({ total: 50_000, n: 10, left: 0, state: 'ended' }, 'Victor', '').line).toBe('This Spray has ended');
    expect(sprayCardProps(undefined, 'Victor', '')).toEqual({ kicker: "You're invited to a Spray", line: 'Open it, type your name and catch a share' });
  });
});

describe('/api/og/spray', () => {
  it('a forged n= does not change the amount: only the envelope is read, with no hint from the link', async () => {
    view.mockResolvedValue(found(['caught', 'caught', 'caught', ...Array<St>(7).fill('funded')]));
    const res = await GET(u(`/api/og/spray?e=${ENV}&f=Victor&m=Happy%2040th%2C%20Tolu!&n=999999&c=3&v=1`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=300, stale-while-revalidate=60');
    expect(view).toHaveBeenCalledTimes(1);
    expect(view).toHaveBeenCalledWith(ENV);
    expect((await save(res, 'spray-open')).length).toBeLessThan(300_000);
    expect(await sprayCard(ENV)).toMatchObject({ total: 50_000, n: 10, left: 7 });
  });
  it('an unknown envelope, an invalid key, all caught and all taken back still give a PNG', async () => {
    view.mockResolvedValue({ envelope: '11111111111111111111111111111111', n: 0, found: false, shares: [] });
    for (const q of ['e=11111111111111111111111111111111', 'e=not-a-key', '']) {
      const res = await GET(u(`/api/og/spray?${q}`));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect((await res.arrayBuffer()).byteLength).toBeLessThan(300_000);
    }
    for (const st of [Array<St>(10).fill('caught'), Array<St>(10).fill('reclaimed')]) {
      view.mockResolvedValue(found(st));
      const res = await GET(u(`/api/og/spray?e=${ENV}&f=Victor`));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/png');
      await save(res, `spray-${st[0]}`);
    }
  });
});
