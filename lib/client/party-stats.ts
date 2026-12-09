// Party screen sums and queues, worked out from the catches the screen already shows (pure, no DOM, unit tested).
// Nothing here invents a figure: every name and amount comes from the `caught` list the party screen is given.

/**
 * The catches in `caught` the screen has not shown yet, oldest first, and remember them in `seen`.
 * `caught` arrives newest first. With `forget` (the zero-funds demo only), keys that left `caught` are dropped from
 * `seen` first, so the demo, which starts its pretend party over, pops its pretend guests again on the next round.
 * The live screen never forgets: a poll that briefly comes back short (a lagging RPC node) must not pop old guests again.
 */
export function newCatches<C extends { key: string }>(seen: Set<string>, caught: C[], opts: { forget?: boolean } = {}): C[] {
  if (opts.forget) {
    const now = new Set(caught.map((c) => c.key));
    for (const k of [...seen]) if (!now.has(k)) seen.delete(k);
  }
  const fresh: C[] = [];
  for (let i = caught.length - 1; i >= 0; i--) {
    const c = caught[i];
    if (seen.has(c.key)) continue;
    seen.add(c.key);
    fresh.push(c);
  }
  return fresh;
}

/** Add new catches to the waiting line. It never holds more than `cap`; the rest only count towards "+N more caught!". */
export function popQueue<C>(queue: C[], incoming: C[], cap = 3): { queue: C[]; overflow: number } {
  const all = [...queue, ...incoming];
  return { queue: all.slice(0, cap), overflow: Math.max(0, all.length - cap) };
}

/** What the catch takeover shows: one catch, or the closing "+N more caught!" card. */
export type Pop<C> = { kind: 'catch'; c: C } | { kind: 'more'; n: number };

/** The takeover's state: what is on screen now, what waits, and how many were folded into "+N more". */
export interface Pops<C> { cur: Pop<C> | null; queue: C[]; more: number }

export function emptyPops<C>(): Pops<C> {
  return { cur: null, queue: [], more: 0 };
}

/** The current pop is over: show the next catch, then the "+N more" card, then nothing. */
export function nextPop<C>(s: Pops<C>): Pops<C> {
  if (s.queue.length) return { cur: { kind: 'catch', c: s.queue[0] }, queue: s.queue.slice(1), more: s.more };
  if (s.more > 0) return { cur: { kind: 'more', n: s.more }, queue: [], more: 0 };
  return emptyPops();
}

/** New catches came in: they wait their turn (up to `cap`), and play at once if nothing is on screen. */
export function addPops<C>(s: Pops<C>, incoming: C[], cap = 3): Pops<C> {
  if (!incoming.length) return s;
  const { queue, overflow } = popQueue(s.queue, incoming, cap);
  const next = { cur: s.cur, queue, more: s.more + overflow };
  return next.cur ? next : nextPop(next);
}

// ---------- Lucky split game: the crown for the biggest catch, and the "big one is still in the envelope" tease ----------
// Amounts and statuses here are already public on chain (GET /api/spray/<pk> reads them). The tease only ever states
// an amount: never which share, link or position holds it.

/** Equal split: every share within ₦1 of the others (the demo, and tests). The live TV checks raw USDC instead. */
export function isEqualSplit(amountsNgn: number[]): boolean {
  if (!amountsNgn.length) return false;
  return Math.max(...amountsNgn) - Math.min(...amountsNgn) <= 1;
}

/**
 * Equal split in raw USDC units. An Equal split spreads the remainder one raw unit at a time, so its shares differ by
 * at most 1; this stays true at any naira rate, so rate drift never flips an Equal split into crown mode.
 */
export function isEqualSplitRaw(amountsRaw: bigint[]): boolean {
  if (!amountsRaw.length) return false;
  let max = amountsRaw[0], min = amountsRaw[0];
  for (const a of amountsRaw) { if (a > max) max = a; if (a < min) min = a; }
  return max - min <= BigInt(amountsRaw.length);
}

/**
 * Who holds the crown: the biggest catch. `caught` arrives NEWEST FIRST (as the party screen lists it), so this walks
 * from the end (the oldest catch) and only a strictly bigger amount takes the crown: a tie stays with the earlier catch.
 * Catches with no naira figure (no rate yet) are skipped.
 */
export function crownOf<C extends { key: string; name: string; ngn: number | null }>(caught: C[]): C | null {
  let best: C | null = null;
  for (let i = caught.length - 1; i >= 0; i--) {
    const c = caught[i];
    if (c.ngn == null || !Number.isFinite(c.ngn)) continue;
    if (!best || c.ngn > (best.ngn as number)) best = c;
  }
  return best;
}

/** The biggest share in the spray, only while a share of that size is still waiting to be caught ('funded'). */
export function bigLeft(shares: Array<{ ngn: number | null; status: string }>): number | null {
  let max: number | null = null;
  for (const s of shares) if (s.ngn != null && Number.isFinite(s.ngn) && (max == null || s.ngn > max)) max = s.ngn;
  if (max == null) return null;
  return shares.some((s) => s.ngn === max && s.status === 'funded') ? max : null;
}

/** Shares still waiting to be caught. */
export function leftCount(shares: Array<{ status: string }>): number {
  return shares.filter((s) => s.status === 'funded').length;
}

/** What the party screen needs for the crown and the tease. */
export interface PartyGame {
  equal: boolean;
  crown: { key: string; name: string; ngn: number } | null;
  bigLeftNgn: number | null;
  leftCount: number;
  /** Equal split only: what each share is worth. */
  eachNgn?: number;
}

/** Build it from the catches on the board (newest first) and every share in the spray. */
export function partyGame(
  caught: Array<{ key: string; name: string; ngn: number | null }>,
  shares: Array<{ ngn: number | null; status: string }>,
  equal: boolean,
  eachNgn?: number,
): PartyGame {
  const c = equal ? null : crownOf(caught);
  return {
    equal,
    crown: c && c.ngn != null ? { key: c.key, name: c.name, ngn: c.ngn } : null,
    bigLeftNgn: equal ? null : bigLeft(shares),
    leftCount: leftCount(shares),
    ...(equal && eachNgn != null ? { eachNgn } : {}),
  };
}

/** The pulsing line under the counter, or null when nothing is left to catch. */
export function teaseLine(g: PartyGame, naira: (n: number) => string): string | null {
  if (g.leftCount <= 0) return null;
  if (g.equal) return `${g.eachNgn != null ? `${naira(g.eachNgn)} each · ` : ''}${g.leftCount} left. Scan now!`;
  if (g.bigLeftNgn != null) return `The big one (${naira(g.bigLeftNgn)}) is still in the envelope. Scan now!`;
  return `${g.leftCount} share${g.leftCount === 1 ? '' : 's'} left. Scan now!`;
}

/**
 * Which new catches take the crown from someone. Only a catch that is the crown now, when a different guest held it
 * before, counts: never the first catch of the night, never the catches already on the board when the screen opens
 * (the caller seeds `prev` quietly), and never a demo that starts over (the crown going back is not a catch).
 */
export function newCrownKey(prev: string | null | undefined, now: string | null | undefined, fresh: Array<{ key: string }>): string | null {
  if (!prev || !now || prev === now) return null;
  return fresh.some((c) => c.key === now) ? now : null;
}

// ---------- Finale: "All caught!" and the credits, once every share is caught or taken back ----------
// Every figure comes from the shares the screen already reads (live: claim memos and block times on chain).
// Timing is anchored on the FIRST CATCH, never on the funding tx: a host can fund hours before the party starts.

export interface FinaleShare { name: string; ngn: number | null; status: string; caughtAt?: number; index?: number }

export interface FinaleStats {
  caught: number;
  reclaimed: number;
  /** Naira of the caught shares; null when any caught share has no naira figure (no rate yet). */
  caughtNgn: number | null;
  biggest: { name: string; ngn: number } | null;
  /** The first guest to catch. Null when no caught share has a time. */
  first: { name: string } | null;
  /** Seconds from the first catch to the last; null unless 2+ caught, every one timed, and it took longer than 0 s. */
  durationS: number | null;
  /** Caught shares only, in the order they were caught (ties and untimed shares by index). */
  credits: Array<{ name: string; ngn: number | null }>;
}

const guestName = (s: string | undefined) => (s && s.trim() ? s.trim() : 'A guest');

export function finaleStats(shares: FinaleShare[]): FinaleStats {
  const caught = shares
    .map((s, i) => ({ ...s, index: s.index ?? i }))
    .filter((s) => s.status === 'caught')
    .sort((a, b) => {
      const ta = a.caughtAt ?? Infinity, tb = b.caughtAt ?? Infinity;
      return ta !== tb ? ta - tb : a.index - b.index;
    });
  const credits = caught.map((s) => ({ name: guestName(s.name), ngn: s.ngn != null && Number.isFinite(s.ngn) ? s.ngn : null }));
  let biggest: FinaleStats['biggest'] = null;
  for (const c of credits) if (c.ngn != null && (!biggest || c.ngn > biggest.ngn)) biggest = { name: c.name, ngn: c.ngn };
  const caughtNgn = credits.every((c) => c.ngn != null) ? credits.reduce((t, c) => t + (c.ngn as number), 0) : null;
  const timed = caught.filter((s) => s.caughtAt != null && Number.isFinite(s.caughtAt));
  const first = timed.length ? { name: guestName(timed[0].name) } : null;
  let durationS: number | null = null;
  if (caught.length >= 2 && timed.length === caught.length) {
    const d = Math.round((timed[timed.length - 1].caughtAt as number) - (timed[0].caughtAt as number));
    durationS = d > 0 ? d : null;
  }
  return {
    caught: caught.length,
    reclaimed: shares.filter((s) => s.status === 'reclaimed').length,
    caughtNgn,
    biggest,
    first,
    durationS,
    credits,
  };
}

/** 48 → "48 s", 221 → "3 min 41 s", 3600 → "1 h 0 min". */
export function formatDuration(s: number): string {
  const t = Math.max(0, Math.round(s));
  if (t < 60) return `${t} s`;
  if (t < 3600) return `${Math.floor(t / 60)} min ${t % 60} s`;
  return `${Math.floor(t / 3600)} h ${Math.floor((t % 3600) / 60)} min`;
}

/**
 * The live party is over: the envelope is found, every share it made is on the board, and each one was caught or taken
 * back, with at least one catch. A share still 'funded' or 'empty' (drained, tx not indexed yet) keeps the board open.
 */
export function partyOver(found: boolean, n: number, shares: Array<{ status: string }>): boolean {
  return found && n > 0 && shares.length === n
    && shares.every((s) => s.status === 'caught' || s.status === 'reclaimed')
    && shares.some((s) => s.status === 'caught');
}

// ---------- Guest catch (phone): the note flips and its face rolls through other shares, then lands on hers ----------

/**
 * The amounts the flipped note's face shows: `steps` amounts drawn only from `pool` (the other shares in this spray),
 * then `final` (her share). No amount shows twice in a row, and the one before `final` is never `final`.
 * A pool with fewer than 2 distinct amounts (an Equal split, one share, no naira rate) can't roll: [final], no roll.
 * `rand` in [0, 1) is injectable for tests.
 */
export function rollSequence(final: number, pool: number[], steps = 8, rand: () => number = Math.random): number[] {
  const distinct = [...new Set(pool.filter((v) => Number.isFinite(v)))];
  if (distinct.length < 2 || steps < 1) return [final];
  const seq = new Array<number>(steps + 1);
  seq[steps] = final;
  // Fill from the end: each amount only has to differ from the one after it, and 2+ distinct amounts always allow that.
  for (let i = steps - 1; i >= 0; i--) {
    const ok = distinct.filter((v) => v !== seq[i + 1]);
    seq[i] = ok[Math.min(ok.length - 1, Math.floor(rand() * ok.length))];
  }
  return seq;
}

/**
 * "The big one!": her share is the biggest in the spray, and the spray is not an Equal split. The guest page doesn't
 * know the split type, so it is worked out from the raw USDC amounts (an Equal split's shares differ by a raw unit or so).
 */
export function isBigShare(mineRaw: bigint, allRaw: bigint[]): boolean {
  if (allRaw.length < 2 || isEqualSplitRaw(allRaw)) return false;
  return allRaw.every((a) => a <= mineRaw);
}

// ---------- Guest board (phone): late and returning guests see who caught what instead of a dead end ----------

/**
 * Where a caught share came in: 1 for the first catch. Ordered by `caughtAt` (chain block time, in seconds, so several
 * catches often share a second), ties by index; a catch with no time yet (block time not read) goes last.
 * Ranks only among caught shares. Null when `index` is not a caught share.
 */
export function rankOf(shares: Array<{ index: number; status: string; caughtAt?: number }>, index: number): number | null {
  const caught = shares.filter((s) => s.status === 'caught');
  if (!caught.some((s) => s.index === index)) return null;
  const order = [...caught].sort((a, b) => {
    const ta = a.caughtAt ?? Infinity, tb = b.caughtAt ?? Infinity;
    return ta !== tb ? ta - tb : a.index - b.index;
  });
  return order.findIndex((s) => s.index === index) + 1;
}

/** How often the guest board asks again, and when it gives up: 3 min with nothing new, or 10 min in all. */
export const BOARD_POLL_MS = 10_000;
export const BOARD_IDLE_MS = 3 * 60_000;
export const BOARD_MAX_MS = 10 * 60_000;

/**
 * Should the guest board ask the server again? Only while shares are still waiting (leftRaw is not '0'), the tab is
 * on screen, and it has not run too long, so a phone left open on the board doesn't keep hitting the RPC.
 */
export function shouldPoll(leftRaw: string | null | undefined, visible: boolean, t: { sinceStartMs?: number; sinceChangeMs?: number } = {}): boolean {
  if (leftRaw === '0' || !visible) return false;
  if ((t.sinceStartMs ?? 0) >= BOARD_MAX_MS) return false;
  if ((t.sinceChangeMs ?? 0) >= BOARD_IDLE_MS) return false;
  return true;
}

/**
 * The late guest's heading. Every share gone: "All caught!". Shares still waiting (she lost a race to each one she
 * tried): someone beat her to it, and she can try again.
 */
export function goneTitle(leftRaw: string | null | undefined): { title: string; line: string; retry: boolean } {
  if (leftRaw == null || leftRaw === '0') return { title: 'All caught!', line: 'You were a bit late this time. See who caught what:', retry: false };
  return { title: 'Someone just beat you to it', line: 'There are still shares in the envelope. Try again, or see who caught what:', retry: true };
}

/**
 * "7 of 10 caught · ₦12,000 left", and "· 2 went back to the host" when the host took shares back. It only says
 * "10 of 10" when all 10 were caught. No naira rate: the amount left is left out, never shown as ₦0.
 */
export function boardHeadline(b: { caught: number; n: number; leftNgn: number | null; back?: number }, naira: (n: number) => string): string {
  let s = `${b.caught} of ${b.n} caught`;
  if (b.leftNgn != null && Number.isFinite(b.leftNgn)) s += ` · ${naira(b.leftNgn)} left`;
  if (b.back) s += ` · ${b.back} went back to the host`;
  return s;
}
