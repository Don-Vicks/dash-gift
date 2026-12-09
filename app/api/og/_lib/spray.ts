// What the Spray preview card (/api/og/spray) says. Only the chain data (SprayCardData) sets the amount and shares.
import { naira } from './card';
import type { SprayCardData } from './amount';

/** Bump when the Spray card's design or data changes, so WhatsApp fetches it again. */
export const SPRAY_CARD_VERSION = '1';

/** Pure, so tests can check that nothing but the chain data sets the amount. `host` and `message` are already cleaned. */
export function sprayCardProps(data: SprayCardData | undefined, host: string, message: string) {
  const quote = message ? `“${message}”` : undefined;
  if (!data) return { kicker: "You're invited to a Spray", line: quote ?? 'Open it, type your name and catch a share' };
  const who = host || 'Your host';
  if (data.state === 'open') {
    const shares = `${data.n} shares · ${data.left < data.n ? `${data.left} left` : 'first come, first served'}`;
    return { kicker: `${who} is spraying`, amount: naira(data.total), line: quote ?? shares, sub: quote ? shares : undefined, foot: 'Catch a share' };
  }
  const end = data.state === 'caught' ? 'All caught!' : 'This Spray has ended';
  return { kicker: `${who} sprayed`, amount: naira(data.total), line: quote ?? end, sub: quote ? end : undefined };
}
