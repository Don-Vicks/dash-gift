// The sender's name on claim screens. A /g link with no f= (or the page's "Someone" stand-in) reads as "your friend",
// never "Someone": "ask Someone…" reads badly.
export const SENDER_FALLBACK = 'your friend';

/** Trimmed name, or "your friend" when it's missing or a placeholder. */
export function senderName(raw?: string | null): string {
  const s = (raw ?? '').trim();
  return !s || /^(someone|a friend)$/i.test(s) ? SENDER_FALLBACK : s;
}

export const isNamed = (from: string) => from !== SENDER_FALLBACK;

/** For the start of a sentence: "Your friend sent you a Dash". */
export const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "Hi Ada," or just "Hi," when we don't know the name. */
export const greet = (from: string) => (isNamed(from) ? `Hi ${from},` : 'Hi,');
