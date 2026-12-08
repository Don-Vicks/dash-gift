import { describe, expect, it } from 'vitest';
import { DEMO_HEAD_START, DEMO_PRETEND_MAX, DEMO_SHARES, DEMO_TOTAL_NGN, demoShareFor } from '@/lib/client/spray-demo';

describe('Spray demo', () => {
  it('the pretend shares add up to the pretend total, each at least ₦1,000', () => {
    expect(DEMO_SHARES.reduce((a, [, n]) => a + n, 0)).toBe(DEMO_TOTAL_NGN);
    expect(DEMO_SHARES.every(([, n]) => n >= 1_000)).toBe(true);
  });

  it('pretend guests leave shares for visitors, and start with a few already caught', () => {
    expect(DEMO_PRETEND_MAX).toBeLessThan(DEMO_SHARES.length);
    expect(DEMO_HEAD_START).toBeLessThan(DEMO_PRETEND_MAX);
  });

  it('a demo guest catches a share kept for visitors, the same one for the same name', () => {
    const kept = DEMO_SHARES.slice(DEMO_PRETEND_MAX).map(([, n]) => n);
    for (const name of ['Mum', 'Ada', 'Tolu', 'ọmọ', 'x']) {
      expect(kept).toContain(demoShareFor(name));
      expect(demoShareFor(` ${name.toUpperCase()} `)).toBe(demoShareFor(name.toLowerCase()));
    }
  });
});
