// Spray, browser side: links and device-only records. The link is the state; the seed never leaves the device
// except inside the link itself (in the #fragment).
import bs58 from 'bs58';
import { siteOrigin } from './links';
import { formatNaira } from './format';

export { envelopeKeypair, shareKeypair, shareSeed, sharePubkeys, cleanName, nextFundedShare, pickFundedShare, seedShares, SPRAY_MAX_SHARES, SPRAY_NAME_MAX, SPRAY_MIN_SHARE_NGN } from '@/lib/solana/spray';

export interface SprayMeta { host?: string; message?: string; ngn?: number; shares: number }

/** Guest link: /s/<envelope>?f=&m=&n=&c=#<seed>. `tv` adds &tv=1 (the party screen). */
export function sprayLink(envelope: string, seed: Uint8Array, meta: SprayMeta, opts: { tv?: boolean; origin?: string } = {}): string {
  const q = new URLSearchParams();
  if (meta.host) q.set('f', meta.host.slice(0, 40));
  if (meta.message) q.set('m', meta.message.slice(0, 80));
  if (meta.ngn && Number.isFinite(meta.ngn)) q.set('n', String(Math.round(meta.ngn)));
  q.set('c', String(meta.shares));
  if (opts.tv) q.set('tv', '1');
  return `${(opts.origin ?? siteOrigin()).replace(/\/$/, '')}/s/${envelope}?${q}#${bs58.encode(seed)}`;
}

/**
 * What the host sends to the group chat. Plain and specific: who, how much, how many shares, what to do. The link stays
 * last so WhatsApp builds the Spray card from it. `demo` starts it with "[Demo] " so a demo can't pass as a real Spray.
 */
export function sprayShareText(link: string, meta: SprayMeta, opts: { demo?: boolean } = {}): string {
  const who = meta.host?.trim() || 'Someone';
  const amount = meta.ngn && Number.isFinite(meta.ngn) && meta.ngn > 0 ? ` ${formatNaira(meta.ngn)}` : ' at the party';
  const msg = meta.message?.trim().replace(/\s+/g, ' ');
  const reason = msg ? ` for ${msg}${/[.!?]$/.test(msg) ? '' : '!'}` : '!';
  return `${opts.demo ? '[Demo] ' : ''}${who} is spraying${amount}${reason} ${meta.shares} shares, first come first served. Open it, type your name and catch one: ${link}`;
}

/** What the host sends to themselves, to open the party screen on the TV or a laptop. */
export const sprayTvText = (tvLink: string, opts: { demo?: boolean } = {}) =>
  `${opts.demo ? '[Demo] ' : ''}Open this on the TV or laptop for the party screen: ${tvLink}`;

export interface MySpray {
  envelope: string; seed: string; sender: string; shares: number; ngn: number; usdcTotalRaw: string;
  host?: string; message?: string; createdAt: number; signatures: string[]; status: 'signing' | 'sent' | 'failed';
}

const SPRAYS_KEY = 'dash:my-sprays:v1';
const CAUGHT_KEY = 'dash:spray-caught:v1';
const GUEST_NAME_KEY = 'dash:guest-name:v1';

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const v = window.localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, v: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ }
}

export const listSprays = () => read<MySpray[]>(SPRAYS_KEY, []);
export const findSpray = (envelope: string) => listSprays().find((s) => s.envelope === envelope);
export function upsertSpray(s: MySpray) { write(SPRAYS_KEY, [s, ...listSprays().filter((x) => x.envelope !== s.envelope)]); }

/** Soft one-share-per-device limit: which share this device caught from which spray. */
export const caughtHere = (envelope: string) => read<Record<string, number>>(CAUGHT_KEY, {})[envelope];
export function markCaught(envelope: string, index: number) { write(CAUGHT_KEY, { ...read<Record<string, number>>(CAUGHT_KEY, {}), [envelope]: index }); }

export const getGuestName = () => read<string>(GUEST_NAME_KEY, '');
export const setGuestName = (n: string) => write(GUEST_NAME_KEY, n);

/**
 * The guest's envelope seed, kept in sessionStorage for this tab only, so a page reload during the Phantom connect
 * (mobile wallets can bounce the tab) doesn't lose it after the #fragment was dropped from the address bar.
 * sessionStorage is per tab and cleared when the tab closes; it is never sent anywhere.
 */
const seedKey = (envelope: string) => `dash:spray-seed:${envelope}`;
export function rememberSeed(envelope: string, seed: Uint8Array) {
  try { window.sessionStorage.setItem(seedKey(envelope), bs58.encode(seed)); } catch { /* storage blocked: memory only */ }
}
export function recallSeed(envelope: string): Uint8Array | null {
  try {
    const v = window.sessionStorage.getItem(seedKey(envelope));
    const s = v ? bs58.decode(v) : null;
    return s && s.length === 32 ? s : null;
  } catch { return null; }
}
export function forgetSeed(envelope: string) {
  try { window.sessionStorage.removeItem(seedKey(envelope)); } catch { /* ignore */ }
}
