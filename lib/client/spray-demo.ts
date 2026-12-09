// The zero-funds Spray demo: one pretend party (Tolu's 40th), shared by the party screen (/spray?demo=1) and the demo
// guest (/spray?demo=1&guest=1). A guest who catches a demo share in another tab of the same browser shows up on the
// party screen through a BroadcastChannel; without a room nothing leaves the browser: no server, no wallet, no transactions.
// With a demo room (?room=TOLU40, for filming real phones scanning the TV), the guest's name and the party screen's
// polling go through /api/spray-demo/<room>, which keeps only demo names in memory. Still no wallet, no money.

export const DEMO_TOTAL_NGN = 50_000;
export const DEMO_HOST = 'Victor';
export const DEMO_MESSAGE = 'Happy 40th, Tolu!';

/**
 * A "Lucky" split of ₦50,000 into 10 shares, every share at least ₦1,000, in the order the pretend guests catch them.
 * Ada holds the crown when the screen opens; Chioma takes it from her two steps later (about 6 s in).
 */
export const DEMO_SHARES: Array<[string, number]> = [
  ['Ada', 7_400], ['Tunde', 3_100], ['Emeka', 1_600], ['Bisi', 5_200], ['Chioma', 9_800],
  ['Kemi', 2_300], ['Ifeanyi', 6_900], ['Funke', 1_200], ['Segun', 4_700], ['Ngozi', 7_800],
];

/** How many pretend guests have already caught when the party screen opens, so it never starts empty. */
export const DEMO_HEAD_START = 3;

/**
 * The last shares are kept for real visitors, so a visitor always has one to catch. Only when no visitor has come a few
 * seconds after the other pretend guests are done do the pretend guests take them too, so the board fills and the finale plays.
 */
export const DEMO_RESERVED = 2;
export const DEMO_PRETEND_MAX = DEMO_SHARES.length - DEMO_RESERVED;

export interface DemoCatch { name: string; ngn: number }

/** How many pretend guests can catch before the kept shares, when `reserved` shares wait for visitors. */
export function demoPretendMax(reserved: number) { return DEMO_SHARES.length - reserved; }

/** The kept shares no visitor has caught yet, in order. */
function keptLeft(visitorNgns: number[], reserved: number): Array<[string, number]> {
  const kept = DEMO_SHARES.slice(demoPretendMax(reserved));
  for (const v of visitorNgns) {
    const i = kept.findIndex(([, ngn]) => ngn === v);
    if (i >= 0) kept.splice(i, 1);
  }
  return kept;
}

/**
 * The shares the pretend guests hold, in the order they caught. The first demoPretendMax(reserved) are fixed. Past that
 * (no visitor came in time), they take the kept shares the visitors left, so a full board always adds up to the total.
 */
export function demoPretendShares(pretend: number, visitorNgns: number[], reserved = DEMO_RESERVED): Array<[string, number]> {
  const max = demoPretendMax(reserved);
  const kept = keptLeft(visitorNgns, reserved);
  return [...DEMO_SHARES.slice(0, Math.min(pretend, max)), ...kept.slice(0, Math.max(0, pretend - max))];
}

/**
 * The demo board: who has caught (newest first: visitors, then the pretend guests in reverse) and every share with its
 * status, for the crown and the tease. `pretend` guests took the first shares; each visitor took one of the kept shares
 * at the end, so the shares still waiting are the pretend ones not yet caught and the kept ones no visitor took.
 */
export function demoBoard(pretend: number, visitors: Array<{ key: string; name: string; ngn: number }>, reserved = DEMO_RESERVED) {
  const n = DEMO_SHARES.length;
  const max = demoPretendMax(reserved);
  const mine = demoPretendShares(pretend, visitors.map((v) => v.ngn), reserved);
  const kept = keptLeft(visitors.map((v) => v.ngn), reserved);
  const caught = [
    ...visitors.map((v) => ({ key: v.key, name: v.name, ngn: v.ngn as number | null })),
    ...mine.map(([name, ngn]) => ({ key: name, name, ngn: ngn as number | null })).reverse(),
  ];
  const waiting = [...DEMO_SHARES.slice(Math.min(pretend, max), max), ...kept.slice(Math.max(0, pretend - max))]
    .slice(0, Math.max(0, n - caught.length));
  const shares = [
    ...caught.map((c) => ({ ngn: c.ngn, status: 'caught' })),
    ...waiting.map(([, ngn]) => ({ ngn: ngn as number | null, status: 'funded' })),
  ];
  return { caught, shares };
}

const CHANNEL = 'dash-spray-demo';

/** Tell any open demo party screen in this browser that a guest caught a share. */
export function announceDemoCatch(c: DemoCatch): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const ch = new BroadcastChannel(CHANNEL);
  ch.postMessage(c);
  ch.close();
}

/** Listen for demo guests; returns the unsubscribe function. */
export function onDemoCatch(fn: (c: DemoCatch) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e: MessageEvent) => {
    const d = e.data as Partial<DemoCatch> | null;
    if (d && typeof d.name === 'string' && typeof d.ngn === 'number' && d.ngn > 0) fn({ name: d.name.slice(0, 24), ngn: d.ngn });
  };
  return () => ch.close();
}

/**
 * The share a demo guest catches: one of the shares kept for visitors, chosen from the name so the same name always
 * catches the same amount (a recording can be repeated). Lucky splits are random in a real Spray too.
 */
export function demoShareFor(name: string): number {
  const kept = DEMO_SHARES.slice(DEMO_PRETEND_MAX).map(([, n]) => n);
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return kept[h % kept.length];
}

// ---- Demo room: real phones scanning the demo TV (/spray?demo=1&room=TOLU40) ----

/** Shares a demo room keeps for real phones: the last ones, handed out in order of arrival. */
export const DEMO_ROOM_RESERVED = 4;
export const DEMO_ROOM_SHARES: number[] = DEMO_SHARES.slice(DEMO_SHARES.length - DEMO_ROOM_RESERVED).map(([, n]) => n);

export interface DemoRoomCatch { id: number; name: string; ngn: number; at: number }

/** The room id from a `room` query value: 4 to 8 letters or digits, upper-cased; anything else is no room. */
export function demoRoomFrom(value: string | null | undefined): string | null {
  const r = (value ?? '').trim().toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(r) ? r : null;
}

const roomUrl = (room: string) => `/api/spray-demo/${encodeURIComponent(room)}`;

/** Catch the next share kept for phones in this room. Throws when the party screen's server can't be reached. */
export async function joinDemoRoom(room: string, name: string): Promise<{ ngn: number } | { full: true }> {
  const r = await fetch(roomUrl(room), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
  if (!r.ok) throw new Error(`demo room answered ${r.status}`);
  const d = (await r.json()) as { ngn?: unknown; full?: unknown };
  if (d.full === true) return { full: true };
  if (typeof d.ngn === 'number' && d.ngn > 0) return { ngn: d.ngn };
  throw new Error('demo room answered nothing usable');
}

/** Empty the room, so the next take starts with every phone share free again. Best effort. */
export async function resetDemoRoom(room: string): Promise<void> {
  try { await fetch(roomUrl(room), { method: 'DELETE' }); } catch { /* the next reset tries again */ }
}

/** Read the room's catches every `ms` while the page is visible; returns the stop function. */
export function pollDemoRoom(room: string, cb: (catches: DemoRoomCatch[]) => void, ms = 1000): () => void {
  let stopped = false;
  let busy = false;
  const tick = async () => {
    if (stopped || busy || (typeof document !== 'undefined' && document.hidden)) return;
    busy = true;
    try {
      const r = await fetch(roomUrl(room), { cache: 'no-store' });
      if (r.ok && !stopped) {
        const d = (await r.json()) as { catches?: DemoRoomCatch[] };
        if (Array.isArray(d.catches)) cb(d.catches.filter((c) => typeof c.id === 'number' && typeof c.name === 'string' && typeof c.ngn === 'number'));
      }
    } catch { /* try again next tick */ } finally { busy = false; }
  };
  void tick();
  const t = setInterval(() => void tick(), ms);
  return () => { stopped = true; clearInterval(t); };
}
