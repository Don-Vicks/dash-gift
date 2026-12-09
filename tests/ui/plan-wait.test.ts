import { describe, expect, it } from 'vitest';
import { freshEnough, PLAN_WAIT_LONG_MS, planningWords, PREFETCH_MIN_LEFT_MS } from '@/lib/client/plan-wait';

describe('planning words', () => {
  it('says what is happening, in plain words', () => {
    expect(planningWords(0, { id: 'sol', name: 'Solana coin' })).toBe('Checking the price');
    expect(planningWords(1, { id: 'sol', name: 'Solana coin' })).toBe('Finding the best price for Solana coin…');
    expect(planningWords(1, { id: 'usdc', name: 'digital dollars' })).toBe('Getting your dollars ready…');
  });
  it('never blames the internet, and keeps the long-wait line for waits past normal (a Solana coin plan can take 13 s)', () => {
    expect(PLAN_WAIT_LONG_MS).toBeGreaterThanOrEqual(15_000);
    const long = planningWords(2, { id: 'sol', name: 'Solana coin' });
    expect(long).not.toMatch(/internet/i);
    expect(long).toMatch(/Nothing has moved/);
  });
});

describe('early demo plan', () => {
  it('is shown only with enough of its price hold left to read', () => {
    const now = 1_000_000;
    expect(freshEnough(now + 30_000, now)).toBe(true);
    expect(freshEnough(now + PREFETCH_MIN_LEFT_MS, now)).toBe(true);
    expect(freshEnough(now + PREFETCH_MIN_LEFT_MS - 1, now)).toBe(false);
  });
});
