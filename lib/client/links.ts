// Link building on top of encodeLink. Public card data (sender's first name, message, ₦ amount) rides in the
// query so the server can render the WhatsApp preview (og tags) without the secret. The seed stays in the #fragment.
// CONTRACT NOTE: encodeLink in lib/solana/gift takes no card data; this wrapper adds ?f=&m=&n= to the path.
import bs58 from 'bs58';
import { encodeLink, encodePinLink, whatsappShareUrl } from './gift';

export interface CardMeta {
  from?: string;     // sender's first name
  message?: string;  // message on the card
  ngn?: number;      // ₦ amount at send time (display only; the claim page reads the real amount on chain)
}

export function siteOrigin(): string {
  if (typeof window !== 'undefined') return window.location.origin;
  return process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dashgift.vercel.app';
}

function withQuery(link: string, meta: CardMeta): string {
  const [baseWithQuery, hash] = link.split('#');
  const [base, existing] = baseWithQuery.split('?');
  const q = new URLSearchParams(existing ?? '');
  if (meta.from) q.set('f', meta.from.slice(0, 40));
  if (meta.message) q.set('m', meta.message.slice(0, 120));
  if (meta.ngn && Number.isFinite(meta.ngn)) q.set('n', String(Math.round(meta.ngn)));
  const qs = q.toString();
  return `${base}${qs ? `?${qs}` : ''}${hash !== undefined ? `#${hash}` : ''}`;
}

/**
 * A gift link: /g/<pk>?f=Victor&m=...&n=20000#<seed>.
 * With a PIN: /g/<pinPk>?p=1&f=...#<seed>, where pinPk = pinKeypair(seed, pin) (the caller's giftPubkey must match).
 */
export function giftLink(giftPubkey: string, seed: Uint8Array, meta: CardMeta = {}, origin = siteOrigin(), pin?: string): string {
  if (!pin) return withQuery(encodeLink(origin, giftPubkey, seed), meta);
  const link = encodePinLink(origin, seed, pin);
  if (!link.includes(`/g/${giftPubkey}?`)) throw new Error('giftPubkey does not match seed and PIN');
  return withQuery(link, meta);
}

/** A "kept in this link" link: /k/<pk>#<seed>. Opens "Your gift since you got it". */
export function keptLink(pubkey: string, seed: Uint8Array, meta: { from?: string; pick?: string } = {}, origin = siteOrigin()): string {
  const q = new URLSearchParams();
  if (meta.from) q.set('f', meta.from.slice(0, 40));
  if (meta.pick) q.set('p', meta.pick);
  const qs = q.toString();
  return `${origin.replace(/\/$/, '')}/k/${pubkey}${qs ? `?${qs}` : ''}#${bs58.encode(seed)}`;
}

/**
 * Text the sender shares on WhatsApp. Plain and specific, so it doesn't read like a "money for you, tap here"
 * scam message. The link stays last so WhatsApp builds the card preview from it.
 */
export function shareText(link: string, meta: CardMeta): string {
  const amount = meta.ngn ? `₦${Math.round(meta.ngn).toLocaleString('en-US')}` : 'a gift';
  const msg = meta.message?.trim();
  const lead = msg ? (/[.!?]$/.test(msg) ? `${msg} ` : `${msg}. `) : '';
  const pin = /[?&]p=1(&|#|$)/.test(link) ? " I'll tell you the 4-digit PIN to open it." : '';
  return `${lead}I sent you ${amount} on Dash. Open it and choose what to keep it as: dollars, gold, Apple shares (digital) and more.${pin} ${link}`;
}

export const shareOnWhatsApp = (text: string) => whatsappShareUrl(text);
