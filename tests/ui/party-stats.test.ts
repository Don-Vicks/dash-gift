import { describe, expect, it } from 'vitest';
import { addPops, emptyPops, newCatches, nextPop, popQueue } from '@/lib/client/party-stats';

const k = (...keys: string[]) => keys.map((key) => ({ key }));

describe('newCatches', () => {
  it('returns nothing for keys already seen', () => {
    const seen = new Set(['a', 'b']);
    expect(newCatches(seen, k('b', 'a'))).toEqual([]);
    expect([...seen].sort()).toEqual(['a', 'b']);
  });

  it('returns new keys oldest first and adds them to seen', () => {
    const seen = new Set(['a']);
    // newest first, as the party screen lists them
    expect(newCatches(seen, k('c', 'b', 'a'))).toEqual(k('b', 'c'));
    expect([...seen].sort()).toEqual(['a', 'b', 'c']);
  });

  it('with forget, drops keys that left the board, so a demo that starts over pops again', () => {
    const seen = new Set(['a', 'b', 'c', 'd']);
    expect(newCatches(seen, k('c', 'b', 'a'), { forget: true })).toEqual([]);
    expect([...seen].sort()).toEqual(['a', 'b', 'c']);
    expect(newCatches(seen, k('d', 'c', 'b', 'a'), { forget: true })).toEqual(k('d'));
  });

  it('without forget (the live screen), a guest who drops off a short poll and comes back does not pop again', () => {
    const seen = new Set(['a', 'b', 'c']);
    expect(newCatches(seen, [])).toEqual([]); // a poll that came back empty
    expect(newCatches(seen, k('c', 'b', 'a'))).toEqual([]);
    expect(newCatches(seen, k('d', 'c', 'b', 'a'))).toEqual(k('d'));
  });
});

describe('popQueue', () => {
  it('caps at 3 and reports the overflow', () => {
    expect(popQueue([], k('a', 'b', 'c', 'd', 'e'))).toEqual({ queue: k('a', 'b', 'c'), overflow: 2 });
  });

  it('keeps the ones already waiting first', () => {
    expect(popQueue(k('a', 'b'), k('c', 'd'))).toEqual({ queue: k('a', 'b', 'c'), overflow: 1 });
    expect(popQueue(k('a'), k('b'))).toEqual({ queue: k('a', 'b'), overflow: 0 });
  });
});

describe('takeover order', () => {
  it('plays at most 3 catches, oldest first, then one "+N more" card, then clears', () => {
    let s = addPops(emptyPops<{ key: string }>(), k('a', 'b', 'c', 'd', 'e'));
    const seen: string[] = [];
    while (s.cur) {
      seen.push(s.cur.kind === 'catch' ? s.cur.c.key : `+${s.cur.n}`);
      s = nextPop(s);
    }
    // a plays at once; b and c wait; d and e fold into the card
    expect(seen).toEqual(['a', 'b', 'c', '+2']);
    expect(s).toEqual(emptyPops());
  });

  it('a catch that comes in while one shows waits its turn', () => {
    let s = addPops(emptyPops<{ key: string }>(), k('a'));
    s = addPops(s, k('b'));
    expect(s.cur).toEqual({ kind: 'catch', c: { key: 'a' } });
    s = nextPop(s);
    expect(s.cur).toEqual({ kind: 'catch', c: { key: 'b' } });
    expect(nextPop(s).cur).toBeNull();
  });

  it('nothing new changes nothing', () => {
    const s = emptyPops<{ key: string }>();
    expect(addPops(s, [])).toBe(s);
  });
});
