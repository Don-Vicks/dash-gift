import { describe, expect, it } from 'vitest';
import { addPops, bigLeft, crownOf, emptyPops, isEqualSplit, isEqualSplitRaw, leftCount, newCatches, newCrownKey, nextPop, partyGame, popQueue, teaseLine } from '@/lib/client/party-stats';
import { formatNaira } from '@/lib/client/format';
import { DEMO_HEAD_START, DEMO_SHARES, demoBoard } from '@/lib/client/spray-demo';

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

const g = (key: string, ngn: number | null) => ({ key, name: key, ngn });

describe('Lucky split crown and tease', () => {
  it('isEqualSplit: within ₦1 is equal', () => {
    expect(isEqualSplit([5000, 5000, 5000.6])).toBe(true);
    expect(isEqualSplit([5000, 7000])).toBe(false);
    expect(isEqualSplit([])).toBe(false);
  });

  it('isEqualSplitRaw: an Equal split differs by at most one raw unit per share', () => {
    expect(isEqualSplitRaw([3_333_334n, 3_333_333n, 3_333_333n])).toBe(true);
    expect(isEqualSplitRaw([3_000_000n, 4_000_000n])).toBe(false);
  });

  it('crownOf picks the biggest catch and skips catches with no naira figure', () => {
    expect(crownOf([g('c', 2000), g('b', null), g('a', 7400)])?.key).toBe('a');
    expect(crownOf([g('d', 9800), g('a', 7400)])?.key).toBe('d');
    expect(crownOf([])).toBeNull();
    expect(crownOf([g('a', null)])).toBeNull();
  });

  it('crownOf: a tie stays with the earlier catch, which sits LATER in the newest-first list', () => {
    // newest first: 'late' caught after 'early', same amount
    expect(crownOf([g('late', 9800), g('mid', 100), g('early', 9800)])?.key).toBe('early');
  });

  it('bigLeft gives the biggest share while it is still waiting, then null', () => {
    const shares = [{ ngn: 7400, status: 'caught' }, { ngn: 9800, status: 'funded' }, { ngn: 1200, status: 'funded' }];
    expect(bigLeft(shares)).toBe(9800);
    shares[1].status = 'caught';
    expect(bigLeft(shares)).toBeNull();
    // reclaimed counts as gone too
    expect(bigLeft([{ ngn: 9800, status: 'reclaimed' }, { ngn: 100, status: 'funded' }])).toBeNull();
    expect(bigLeft([{ ngn: null, status: 'funded' }])).toBeNull();
  });

  it('leftCount counts only shares still waiting', () => {
    expect(leftCount([{ status: 'funded' }, { status: 'caught' }, { status: 'reclaimed' }, { status: 'empty' }, { status: 'funded' }])).toBe(2);
  });

  it('teaseLine: the big one, then shares left, then nothing; Equal says each', () => {
    const lucky = (bigLeftNgn: number | null, left: number) => teaseLine({ equal: false, crown: null, bigLeftNgn, leftCount: left }, formatNaira);
    expect(lucky(9800, 7)).toBe('The big one (₦9,800) is still in the envelope. Scan now!');
    expect(lucky(null, 4)).toBe('4 shares left. Scan now!');
    expect(lucky(null, 1)).toBe('1 share left. Scan now!');
    expect(lucky(null, 0)).toBeNull();
    const equal = (left: number) => teaseLine({ equal: true, crown: null, bigLeftNgn: null, leftCount: left, eachNgn: 5000 }, formatNaira);
    expect(equal(4)).toBe('₦5,000 each · 4 left. Scan now!');
    expect(equal(1)).toBe('₦5,000 each · 1 left. Scan now!');
    expect(equal(0)).toBeNull();
  });

  it('an Equal split has no crown and no big one', () => {
    const p = partyGame([g('a', 5000)], [{ ngn: 5000, status: 'caught' }, { ngn: 5000, status: 'funded' }], true, 5000);
    expect(p).toEqual({ equal: true, crown: null, bigLeftNgn: null, leftCount: 1, eachNgn: 5000 });
  });

  it('NEW CROWN only when the crown moves to a new catch from someone who held it', () => {
    expect(newCrownKey('ada', 'chioma', [{ key: 'chioma' }])).toBe('chioma');
    expect(newCrownKey(undefined, 'ada', [{ key: 'ada' }])).toBeNull(); // first catch of the night
    expect(newCrownKey('ada', 'ada', [{ key: 'bisi' }])).toBeNull(); // a smaller catch
    expect(newCrownKey('chioma', 'ada', [])).toBeNull(); // the demo starting over
  });
});

describe('demo crown order', () => {
  const at = (pretend: number, visitors: Array<{ key: string; name: string; ngn: number }> = []) => {
    const b = demoBoard(pretend, visitors);
    return partyGame(b.caught, b.shares, false);
  };

  it('Ada holds the crown at load; Chioma takes it at pretend index 4 and the big one is gone', () => {
    const start = at(DEMO_HEAD_START);
    expect(start.crown?.name).toBe('Ada');
    expect(start.bigLeftNgn).toBe(9800);
    expect(teaseLine(start, formatNaira)).toBe('The big one (₦9,800) is still in the envelope. Scan now!');
    expect(at(4).crown?.name).toBe('Ada');
    expect(DEMO_SHARES[4][0]).toBe('Chioma');
    const after = at(5);
    expect(after.crown?.name).toBe('Chioma');
    expect(after.bigLeftNgn).toBeNull();
    expect(after.leftCount).toBe(5);
    expect(teaseLine(after, formatNaira)).toBe('5 shares left. Scan now!');
  });

  it('a visitor who catches ₦7,800 before Chioma takes the crown from Ada, and the shares left stay right', () => {
    const p = at(DEMO_HEAD_START, [{ key: 'v1', name: 'Mum', ngn: 7800 }]);
    expect(p.crown?.name).toBe('Mum');
    expect(p.leftCount).toBe(DEMO_SHARES.length - DEMO_HEAD_START - 1);
    expect(p.bigLeftNgn).toBe(9800);
  });
});
