// Single import point for gift-link crypto in the UI (core module owned by the Solana builder).
export { newSeed, keypairFromSeed, encodeLink, decodeFragment, whatsappShareUrl, linkMatches, pinKeypair, pinKeypairAsync, encodePinLink, newPin, PIN_RE } from '@/lib/solana/gift';
