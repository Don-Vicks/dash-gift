import bs58 from 'bs58';

// Single import point for gift-link crypto in the UI (core module owned by the Solana builder).
export { newSeed, keypairFromSeed, encodeLink, decodeFragment, whatsappShareUrl, linkMatches, pinKeypair, pinKeypairAsync, encodePinLink, newPin, PIN_RE } from '@/lib/solana/gift';

/**
 * A gift (/g) or kept (/k) link's seed, kept in sessionStorage for this tab only, so a reload during the Phantom connect
 * (mobile wallets can bounce the tab) doesn't lose it after the #fragment was dropped from the address bar. Same idea
 * as Spray's rememberSeed. Stored only once the seed derives the path pubkey; for PIN links the seed, never the PIN.
 * sessionStorage is per tab and cleared when the tab closes; it is never sent anywhere.
 */

export type SeedScope = 'gift' | 'kept';
const linkSeedKey = (scope: SeedScope, pubkey: string) => `dash:${scope}-seed:${pubkey}`;
export function rememberLinkSeed(scope: SeedScope, pubkey: string, seed: Uint8Array) {
  try { window.sessionStorage.setItem(linkSeedKey(scope, pubkey), bs58.encode(seed)); } catch { /* storage blocked: memory only */ }
}
export function recallLinkSeed(scope: SeedScope, pubkey: string): Uint8Array | null {
  try {
    const v = window.sessionStorage.getItem(linkSeedKey(scope, pubkey));
    const s = v ? bs58.decode(v) : null;
    return s && s.length === 32 ? s : null;
  } catch { return null; }
}
export function forgetLinkSeed(scope: SeedScope, pubkey: string) {
  try { window.sessionStorage.removeItem(linkSeedKey(scope, pubkey)); } catch { /* ignore */ }
}
/** The page's full link with the seed back in the #fragment (the address bar has dropped it). */
export function fullLinkWithSeed(seed: Uint8Array): string {
  return `${window.location.origin}${window.location.pathname}${window.location.search}#${bs58.encode(seed)}`;
}
