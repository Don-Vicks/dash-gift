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
