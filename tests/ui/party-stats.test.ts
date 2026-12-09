import { describe, expect, it } from 'vitest';
import { BOARD_IDLE_MS, BOARD_MAX_MS, addPops, bigLeft, boardHeadline, goneTitle, rankOf, shouldPoll, isBigShare, rollSequence, crownOf, emptyPops, finaleStats, formatDuration, partyOver, isEqualSplit, isEqualSplitRaw, leftCount, newCatches, newCrownKey, nextPop, partyGame, popQueue, teaseLine } from '@/lib/client/party-stats';
import { formatNaira } from '@/lib/client/format';
import { DEMO_HEAD_START, DEMO_PRETEND_MAX, DEMO_SHARES, DEMO_TOTAL_NGN, demoBoard, demoPretendShares } from '@/lib/client/spray-demo';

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

describe('finaleStats', () => {
  const shares = [
    { name: 'Ada', ngn: 7_400, status: 'caught', caughtAt: 1_000 },
    { name: 'Tunde', ngn: 3_100, status: 'reclaimed' },
    { name: '', ngn: 9_800, status: 'caught', caughtAt: 1_221 },
    { name: 'Bisi', ngn: 5_200, status: 'caught', caughtAt: 1_048 },
  ];

  it('credits the caught shares only, in the order caught, and leaves the taken-back share out of every figure', () => {
    const s = finaleStats(shares);
    expect(s.caught).toBe(3);
    expect(s.reclaimed).toBe(1);
    expect(s.credits).toEqual([{ name: 'Ada', ngn: 7_400 }, { name: 'Bisi', ngn: 5_200 }, { name: 'A guest', ngn: 9_800 }]);
    expect(s.caughtNgn).toBe(22_400);
    expect(s.biggest).toEqual({ name: 'A guest', ngn: 9_800 });
    expect(s.first).toEqual({ name: 'Ada' });
    expect(s.durationS).toBe(221);
  });

  it('times run from the first catch, not the funding: no duration when a caught share has no time', () => {
    const s = finaleStats([{ ...shares[0], caughtAt: undefined }, shares[2], shares[3]]);
    expect(s.first).toEqual({ name: 'Bisi' });
    expect(s.durationS).toBeNull();
    expect(s.credits.map((c) => c.name)).toEqual(['Bisi', 'A guest', 'Ada']);
  });

  it('one catch: no duration; no times at all: no first', () => {
    expect(finaleStats([shares[0], shares[1]]).durationS).toBeNull();
    const untimed = finaleStats([{ name: 'Ada', ngn: 100, status: 'caught' }, { name: 'Bisi', ngn: 200, status: 'caught' }]);
    expect(untimed.first).toBeNull();
    expect(untimed.durationS).toBeNull();
    expect(untimed.credits.map((c) => c.name)).toEqual(['Ada', 'Bisi']);
  });

  it('a tie in time keeps share order; a tie in amount keeps the earlier catch as biggest', () => {
    const s = finaleStats([
      { name: 'B', ngn: 500, status: 'caught', caughtAt: 10, index: 1 },
      { name: 'A', ngn: 500, status: 'caught', caughtAt: 10, index: 0 },
    ]);
    expect(s.credits.map((c) => c.name)).toEqual(['A', 'B']);
    expect(s.biggest).toEqual({ name: 'A', ngn: 500 });
  });

  it('no naira rate: no total and no biggest, names still credited', () => {
    const s = finaleStats([{ name: 'Ada', ngn: null, status: 'caught', caughtAt: 5 }]);
    expect(s.caughtNgn).toBeNull();
    expect(s.biggest).toBeNull();
    expect(s.credits).toEqual([{ name: 'Ada', ngn: null }]);
  });

  it('the demo board, full, gives Ada first and Chioma the biggest catch', () => {
    const s = finaleStats(DEMO_SHARES.map(([name, ngn], k) => ({ name, ngn, status: 'caught', caughtAt: 8 + 6 * k })));
    expect(s.first).toEqual({ name: 'Ada' });
    expect(s.biggest).toEqual({ name: 'Chioma', ngn: 9_800 });
    expect(s.caughtNgn).toBe(50_000);
    expect(s.durationS).toBe(54);
  });
});

describe('demo finale total', () => {
  it('a visitor and the late pretend guests fill the board with every share once, so it adds up to the total', () => {
    for (const [, v] of DEMO_SHARES.slice(DEMO_PRETEND_MAX)) {
      const board = demoBoard(DEMO_SHARES.length - 1, [{ key: 'v1', name: 'Mum', ngn: v }]);
      expect(board.caught).toHaveLength(DEMO_SHARES.length);
      expect(board.caught.reduce((t, c) => t + (c.ngn ?? 0), 0)).toBe(DEMO_TOTAL_NGN);
    }
    expect(demoPretendShares(DEMO_SHARES.length, []).reduce((t, [, n]) => t + n, 0)).toBe(DEMO_TOTAL_NGN);
  });
});

describe('formatDuration', () => {
  it('reads like a person would say it', () => {
    expect(formatDuration(48)).toBe('48 s');
    expect(formatDuration(221)).toBe('3 min 41 s');
    expect(formatDuration(3600)).toBe('1 h 0 min');
    expect(formatDuration(0)).toBe('0 s');
  });
});

describe('partyOver', () => {
  const st = (...xs: string[]) => xs.map((status) => ({ status }));
  it('only when every share is caught or taken back, all of them are on the board, and one was caught', () => {
    expect(partyOver(true, 3, st('caught', 'reclaimed', 'caught'))).toBe(true);
    expect(partyOver(true, 3, st('caught', 'funded', 'caught'))).toBe(false);
    expect(partyOver(true, 3, st('caught', 'empty', 'caught'))).toBe(false);
    expect(partyOver(true, 3, st('caught', 'caught'))).toBe(false);
    expect(partyOver(true, 2, st('reclaimed', 'reclaimed'))).toBe(false);
    expect(partyOver(false, 1, st('caught'))).toBe(false);
  });
});

describe('rollSequence (the flipped note rolls through other shares, then lands on hers)', () => {
  const pool = [7_400, 3_100, 1_600, 5_200, 9_800];
  it('ends on final, rolls `steps` amounts first, draws only from the pool, never the same twice in a row', () => {
    for (const r of [() => 0, () => 0.5, () => 0.99, Math.random]) {
      const seq = rollSequence(7_800, pool, 8, r);
      expect(seq).toHaveLength(9);
      expect(seq[seq.length - 1]).toBe(7_800);
      for (const v of seq.slice(0, -1)) expect(pool).toContain(v);
      for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
    }
  });
  it('a pool holding final still never shows final just before it lands', () => {
    const seq = rollSequence(4_700, [4_700, 9_800], 8, () => 0);
    expect(seq[seq.length - 1]).toBe(4_700);
    expect(seq[seq.length - 2]).toBe(9_800);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
  });
  it('a pool of 0 or 1 distinct amounts (Equal split, one share, no rate) gives no roll: [final]', () => {
    expect(rollSequence(5_000, [])).toEqual([5_000]);
    expect(rollSequence(5_000, [5_000])).toEqual([5_000]);
    expect(rollSequence(5_000, [5_000, 5_000, 5_000])).toEqual([5_000]);
    expect(rollSequence(5_000, [NaN, 3_000])).toEqual([5_000]);
  });
});

describe('isBigShare (the "The big one!" chip)', () => {
  it('only the biggest share of a Lucky split', () => {
    expect(isBigShare(9_800_000n, [7_400_000n, 9_800_000n, 1_600_000n])).toBe(true);
    expect(isBigShare(7_400_000n, [7_400_000n, 9_800_000n, 1_600_000n])).toBe(false);
  });
  it('never on an Equal split (the first shares carry one extra raw unit) or a single share', () => {
    expect(isBigShare(3_333_334n, [3_333_334n, 3_333_333n, 3_333_333n])).toBe(false);
    expect(isBigShare(5_000_000n, [5_000_000n])).toBe(false);
  });
});

describe('rankOf', () => {
  const sh = (index: number, status: string, caughtAt?: number) => ({ index, status, caughtAt });

  it('orders by caughtAt and breaks ties by index', () => {
    const shares = [sh(0, 'caught', 105), sh(1, 'caught', 100), sh(2, 'caught', 100), sh(3, 'funded'), sh(4, 'caught', 101)];
    expect(rankOf(shares, 1)).toBe(1);
    expect(rankOf(shares, 2)).toBe(2);
    expect(rankOf(shares, 4)).toBe(3);
    expect(rankOf(shares, 0)).toBe(4);
  });

  it('puts a catch with no block time yet last', () => {
    expect(rankOf([sh(0, 'caught'), sh(1, 'caught', 200)], 0)).toBe(2);
  });

  it('returns null for a share that was not caught', () => {
    const shares = [sh(0, 'caught', 1), sh(1, 'funded'), sh(2, 'reclaimed', 3)];
    expect(rankOf(shares, 1)).toBeNull();
    expect(rankOf(shares, 2)).toBeNull();
    expect(rankOf(shares, 9)).toBeNull();
  });

  it('ranks only among caught shares', () => {
    expect(rankOf([sh(0, 'reclaimed', 1), sh(1, 'caught', 5)], 1)).toBe(1);
  });
});

describe('shouldPoll', () => {
  it('stops when nothing is left', () => {
    expect(shouldPoll('0', true)).toBe(false);
  });
  it('pauses while the tab is hidden', () => {
    expect(shouldPoll('5000000', false)).toBe(false);
    expect(shouldPoll('5000000', true)).toBe(true);
  });
  it('keeps asking before the first answer', () => {
    expect(shouldPoll(null, true)).toBe(true);
  });
  it('gives up after a quiet spell or a long run', () => {
    expect(shouldPoll('5000000', true, { sinceChangeMs: BOARD_IDLE_MS })).toBe(false);
    expect(shouldPoll('5000000', true, { sinceStartMs: BOARD_MAX_MS, sinceChangeMs: 0 })).toBe(false);
    expect(shouldPoll('5000000', true, { sinceStartMs: 60_000, sinceChangeMs: 10_000 })).toBe(true);
  });
});

describe('goneTitle', () => {
  it('says All caught! only when nothing is left', () => {
    expect(goneTitle('0')).toMatchObject({ title: 'All caught!', retry: false });
    expect(goneTitle('0').line).toBe('You were a bit late this time. See who caught what:');
  });
  it('offers a retry when shares are still waiting', () => {
    expect(goneTitle('1200000')).toMatchObject({ title: 'Someone just beat you to it', retry: true });
  });
});

describe('boardHeadline', () => {
  it('counts what was caught and what is left', () => {
    expect(boardHeadline({ caught: 10, n: 10, leftNgn: 0 }, formatNaira)).toBe('10 of 10 caught · ₦0 left');
    expect(boardHeadline({ caught: 8, n: 10, leftNgn: 12_000 }, formatNaira)).toBe('8 of 10 caught · ₦12,000 left');
  });
  it('never says 10 of 10 when the host took shares back', () => {
    expect(boardHeadline({ caught: 7, n: 10, leftNgn: 0, back: 3 }, formatNaira)).toBe('7 of 10 caught · ₦0 left · 3 went back to the host');
  });
  it('leaves the naira out when there is no rate, never ₦0', () => {
    expect(boardHeadline({ caught: 2, n: 10, leftNgn: null }, formatNaira)).toBe('2 of 10 caught');
  });
});
