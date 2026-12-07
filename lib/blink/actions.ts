// Solana Actions types (hand-written: @solana/actions is not installed) and the GET response.
export interface LinkedAction { type: 'transaction'; label: string; href: string }
export interface ActionGetResponse {
  type: 'action';
  icon: string; title: string; description: string; label: string;
  links: { actions: LinkedAction[] };
}
export interface ActionPostResponse { type: 'transaction'; transaction: string; message?: string }

export const BLINK_PICKS = [
  { id: 'usdc', label: 'Dollars' },
  { id: 'aaplx', label: 'Apple shares' },
  { id: 'sol', label: 'Solana coin' },
] as const;
export type BlinkPickId = (typeof BLINK_PICKS)[number]['id'];

/** The mini-Dash the viewer's own wallet runs: this much naira worth of their own USDC. */
export const BLINK_NGN = 2_000;

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://dashgift.vercel.app').replace(/\/$/, '');

export function buildGetResponse(pk: string): ActionGetResponse {
  const q = new URLSearchParams({ n: '20000', m: 'Pick what you want. The price is guaranteed or nothing moves.' });
  return {
    type: 'action',
    icon: `${siteUrl()}/api/og/gift?${q}`,
    title: 'Open a ₦20,000 Dash',
    description:
      'Dash gifts a naira amount that the receiver turns into dollars, Apple shares or Solana coin. ' +
      'A real gift link keeps its secret in the part after the #, which a Blink cannot carry, so this Blink is a try-it version. ' +
      `Pick one and your own wallet buys about ₦${BLINK_NGN.toLocaleString('en-NG')} of it from your own USDC. ` +
      'Your wallet signs and pays, and the transaction carries the Dash guarantee: if you would get less than the CoinGecko-priced floor, the whole thing fails and nothing moves.',
    label: 'Open',
    links: {
      actions: BLINK_PICKS.map((p) => ({
        type: 'transaction' as const,
        label: p.label,
        href: `/api/actions/claim/${pk}?pick=${p.id}`,
      })),
    },
  };
}
