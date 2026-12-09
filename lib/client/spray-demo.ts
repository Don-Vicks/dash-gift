// The zero-funds Spray demo: one pretend party (Tolu's 40th), shared by the party screen (/spray?demo=1) and the demo
// guest (/spray?demo=1&guest=1). A guest who catches a demo share in another tab of the same browser shows up on the
// party screen through a BroadcastChannel. Nothing leaves the browser: no server, no wallet, no transactions.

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

/**
 * The shares the pretend guests hold, in the order they caught. The first DEMO_PRETEND_MAX are fixed. Past that (no
 * visitor came in time), they take the kept shares the visitors left, so a full board always adds up to the total.
 */
export function demoPretendShares(pretend: number, visitorNgns: number[]): Array<[string, number]> {
  const kept = DEMO_SHARES.slice(DEMO_PRETEND_MAX);
  for (const v of visitorNgns) {
    const i = kept.findIndex(([, ngn]) => ngn === v);
    if (i >= 0) kept.splice(i, 1);
  }
  return [...DEMO_SHARES.slice(0, Math.min(pretend, DEMO_PRETEND_MAX)), ...kept.slice(0, Math.max(0, pretend - DEMO_PRETEND_MAX))];
}

/**
 * The demo board: who has caught (newest first: visitors, then the pretend guests in reverse) and every share with its
 * status, for the crown and the tease. `pretend` guests took the first shares; each visitor took one of the shares at
 * the end, so the shares still waiting are the ones in between.
 */
export function demoBoard(pretend: number, visitors: Array<{ key: string; name: string; ngn: number }>) {
  const n = DEMO_SHARES.length;
  const mine = demoPretendShares(pretend, visitors.map((v) => v.ngn));
  const caught = [
    ...visitors.map((v) => ({ key: v.key, name: v.name, ngn: v.ngn as number | null })),
    ...mine.map(([name, ngn]) => ({ key: name, name, ngn: ngn as number | null })).reverse(),
  ];
  const shares = [
    ...caught.map((c) => ({ ngn: c.ngn, status: 'caught' })),
    ...DEMO_SHARES.slice(pretend, Math.max(pretend, n - visitors.length)).map(([, ngn]) => ({ ngn: ngn as number | null, status: 'funded' })),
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
