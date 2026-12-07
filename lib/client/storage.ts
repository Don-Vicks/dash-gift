// Device-only storage: "My Dashes" (sender) and kept links (receiver). The link is the state; there is no database.

export interface MyDash {
  giftPubkey: string;
  seed: string;          // base58; needed to take the gift back. Never leaves this device.
  link: string;
  ngn: number;
  usdcRaw: string;
  message?: string;
  from?: string;
  createdAt: number;     // ms
  status: 'signing' | 'sent' | 'opened' | 'taken-back' | 'failed';
  signature?: string;
  pin?: string;          // PIN-locked link: the gift key is pinKeypair(seed, pin). Kept here so the sender can take it back.
}

export interface KeptGift {
  pubkey: string;
  seed: string;          // base58
  link: string;
  pickId: string;
  from?: string;
  fromGift?: string;      // the gift link this came from
  ngnAtClaim?: number;
  qtyUi?: number;
  claimedAt: number;     // ms
  saved: boolean;        // tapped "Save to my WhatsApp"
}

const DASHES_KEY = 'dash:my-dashes:v1';
const KEPT_KEY = 'dash:kept:v1';
const NAME_KEY = 'dash:sender-name:v1';

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const v = window.localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode: ignore */ }
}

export const listDashes = () => read<MyDash[]>(DASHES_KEY, []);
export function upsertDash(d: MyDash) {
  const all = listDashes().filter((x) => x.giftPubkey !== d.giftPubkey);
  write(DASHES_KEY, [d, ...all]);
}
export function patchDash(giftPubkey: string, patch: Partial<MyDash>) {
  write(DASHES_KEY, listDashes().map((x) => (x.giftPubkey === giftPubkey ? { ...x, ...patch } : x)));
}

export const listKept = () => read<KeptGift[]>(KEPT_KEY, []);
export function upsertKept(k: KeptGift) {
  write(KEPT_KEY, [k, ...listKept().filter((x) => x.pubkey !== k.pubkey)]);
}
export const findKept = (pubkey: string) => listKept().find((k) => k.pubkey === pubkey);

export const getSenderName = () => read<string>(NAME_KEY, '');
export const setSenderName = (n: string) => write(NAME_KEY, n);
