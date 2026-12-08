import { describe, expect, it } from 'vitest';
import { DEMO_HEAD_START, DEMO_SHARES, DEMO_TOTAL_NGN, demoShareFor } from '@/lib/client/spray-demo';

describe('Spray demo', () => {
  it('the pretend shares add up to the pretend total, each at least ₦1,000', () => {
    expect(DEMO_SHARES.reduce((a, [, n]) => a + n, 0)).toBe(DEMO_TOTAL_NGN);
    expect(DEMO_SHARES.every(([, n]) => n >= 1_000)).toBe(true);
  });

  it('a demo guest catches one of the shares nobody has taken yet, the same one for the same name', () => {
    const left = DEMO_SHARES.slice(DEMO_HEAD_START).map(([, n]) => n);
    for (const name of ['Mum', 'Ada', 'Tolu', 'ọmọ', 'x']) {
      const ngn = demoShareFor(name, DEMO_HEAD_START);
      expect(left).toContain(ngn);
      expect(demoShareFor(` ${name.toUpperCase()} `, DEMO_HEAD_START)).toBe(demoShareFor(name.toLowerCase(), DEMO_HEAD_START));
    }
  });

  it('never runs out of shares to pick from', () => {
    expect(demoShareFor('Mum', DEMO_SHARES.length + 5)).toBe(DEMO_SHARES[DEMO_SHARES.length - 1][1]);
  });
});
