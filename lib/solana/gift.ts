// Gift links: a 32-byte seed lives only in the URL fragment; the gift keypair is derived from it.
// Browser-safe: no Node-only imports.
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { scrypt, scryptAsync } from '@noble/hashes/scrypt.js';

/** 32 random bytes from the platform CSPRNG. */
export function newSeed(): Uint8Array {
  const seed = new Uint8Array(32);
  crypto.getRandomValues(seed);
  return seed;
}

/** The gift keypair is the ed25519 keypair whose seed is the 32 bytes. */
export function keypairFromSeed(seed: Uint8Array): Keypair {
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  return Keypair.fromSeed(seed);
}

/**
 * `<site>/g/<giftPubkey>#<seed base58>`. The fragment never reaches a server or a link-preview fetcher.
 * Accepts (site, seed) or (site, giftPubkey, seed); the pubkey is derived from the seed either way and must match.
 */
export function encodeLink(siteUrl: string, seed: Uint8Array): string;
export function encodeLink(siteUrl: string, giftPubkey: string, seed: Uint8Array): string;
export function encodeLink(siteUrl: string, a: Uint8Array | string, b?: Uint8Array): string {
  const seed = typeof a === 'string' ? b! : a;
  const pk = keypairFromSeed(seed).publicKey.toBase58();
  if (typeof a === 'string' && a !== pk) throw new Error('giftPubkey does not match seed');
  return `${siteUrl.replace(/\/+$/, '')}/g/${pk}#${bs58.encode(seed)}`;
}

/** Seed from a `location.hash` ("#<base58>" or "<base58>"). Null when missing or malformed. */
export function decodeFragment(hash: string): Uint8Array | null {
  const raw = hash.replace(/^#/, '').split(/[?&]/)[0]?.trim();
  if (!raw) return null;
  try {
    const seed = bs58.decode(raw);
    return seed.length === 32 ? seed : null;
  } catch {
    return null;
  }
}

/** True when the seed in the fragment derives the pubkey in the path (a tampered link derives another key). */
export function linkMatches(giftPubkey: string, seed: Uint8Array): boolean {
  return keypairFromSeed(seed).publicKey.toBase58() === giftPubkey;
}

/**
 * wa.me share URL. The whole text (link included) is URL-encoded, so `#` becomes `%23`
 * and WhatsApp keeps the seed. Pass the link separately or already inside `text`.
 */
export function whatsappShareUrl(text: string, link?: string): string {
  const full = link ? `${text}${text ? ' ' : ''}${link}` : text;
  return `https://wa.me/?text=${encodeURIComponent(full)}`;
}

/**
 * Tier 2 PIN lock: gift key = Keypair.fromSeed(scrypt(seed, "dash-pin:" + PIN)). The link carries the seed in the
 * #fragment as usual and `p=1` in the query; the path holds the PIN-derived pubkey. The seed alone derives
 * keypairFromSeed(seed), which holds nothing, so a leaked link without the PIN opens an empty key.
 *
 * Cost: N=2^13, r=8 (8 MiB) takes ~35 ms on a laptop and ~150-250 ms on a cheap Android phone.
 * KNOWN LIMIT: 4 digits is 10,000 PINs. Anyone holding the full link can try them all offline in minutes
 * (10k x ~35 ms ≈ 6 min on one laptop core), because the path pubkey tells them when a guess is right.
 * The PIN stops a forwarded or shoulder-surfed link from being opened on the spot (and gives the sender
 * time to take the gift back); it is not a defence against a determined attacker who has the link.
 * There is no lockout because there is no server-side secret to lock.
 */
export const PIN_SCRYPT = { N: 2 ** 13, r: 8, p: 1, dkLen: 32 } as const;
export const PIN_RE = /^\d{4}$/;
const pinSalt = (pin: string) => new TextEncoder().encode(`dash-pin:${pin}`);
function checkPin(pin: string) {
  if (!PIN_RE.test(pin)) throw new Error('PIN must be 4 digits');
}
export function pinKeypair(seed: Uint8Array, pin: string): Keypair {
  checkPin(pin);
  return Keypair.fromSeed(scrypt(seed, pinSalt(pin), PIN_SCRYPT));
}
/** Same as pinKeypair, but yields to the event loop so the phone's UI stays responsive. */
export async function pinKeypairAsync(seed: Uint8Array, pin: string): Promise<Keypair> {
  checkPin(pin);
  return Keypair.fromSeed(await scryptAsync(seed, pinSalt(pin), PIN_SCRYPT));
}

/** A fresh 4-digit PIN from the platform CSPRNG (unbiased: rejection sampling). */
export function newPin(): string {
  const b = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(b);
    if (b[0] < 4_294_960_000) return String(b[0] % 10_000).padStart(4, '0');
  }
}

/** `<site>/g/<pinPubkey>?p=1#<seed base58>`: the claim page asks for the PIN before deriving the key. */
export function encodePinLink(siteUrl: string, seed: Uint8Array, pin: string): string {
  const pk = pinKeypair(seed, pin).publicKey.toBase58();
  return `${siteUrl.replace(/\/+$/, '')}/g/${pk}?p=1#${bs58.encode(seed)}`;
}
