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
