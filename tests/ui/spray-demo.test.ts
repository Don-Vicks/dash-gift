import { describe, expect, it } from 'vitest';
import { DEMO_HEAD_START, DEMO_PRETEND_MAX, DEMO_ROOM_RESERVED, DEMO_SHARES, DEMO_TOTAL_NGN, demoBoard, demoPretendMax, demoRoomFrom, demoShareFor } from '@/lib/client/spray-demo';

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

  it('a demo room id is 4 to 8 letters or digits, upper-cased', () => {
    expect(demoRoomFrom('tolu40')).toBe('TOLU40');
    expect(demoRoomFrom('x')).toBeNull();
    expect(demoRoomFrom('TOO-LONG-ROOM')).toBeNull();
    expect(demoRoomFrom(null)).toBeNull();
  });

  it('a room keeps 4 shares for phones, so the pretend guests stop at 6', () => {
    expect(demoPretendMax(4)).toBe(6);
    expect(DEMO_ROOM_RESERVED).toBe(4);
  });

  it('in a room, the pretend guests and the phones fill the board with every share once', () => {
    const phones = DEMO_SHARES.slice(6, 8).map(([, ngn], i) => ({ key: `r${i}`, name: `Phone${i}`, ngn }));
    const held = demoBoard(10, phones.slice(0, 1), 4); // F pressed after one phone caught
    expect(held.caught).toHaveLength(DEMO_SHARES.length);
    expect(held.caught.reduce((t, c) => t + (c.ngn ?? 0), 0)).toBe(DEMO_TOTAL_NGN);
    const waiting = demoBoard(6, phones, 4);
    expect(waiting.caught).toHaveLength(8);
    // the shares still waiting are the two kept ones no phone caught
    expect(waiting.shares.filter((s) => s.status === 'funded').map((s) => s.ngn)).toEqual(DEMO_SHARES.slice(8).map(([, n]) => n));
  });
});
