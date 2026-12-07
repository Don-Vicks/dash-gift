// Gift links: a 32-byte seed lives only in the URL fragment; the gift keypair is derived from it.
// Browser-safe: no Node-only imports.
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import { scrypt } from '@noble/hashes/scrypt.js';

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

/** Tier 2 PIN: gift key = scrypt(seed, "dash-pin:" + PIN). A wrong PIN derives an unrelated, empty key. */
export const PIN_SCRYPT = { N: 2 ** 15, r: 8, p: 1, dkLen: 32 } as const;
export function pinKeypair(seed: Uint8Array, pin: string): Keypair {
  if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN must be 4-8 digits');
  const salt = new TextEncoder().encode(`dash-pin:${pin}`);
  return Keypair.fromSeed(scrypt(seed, salt, PIN_SCRYPT));
}
