import type { Metadata } from 'next';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { WalletProvider } from '@/components/WalletProvider';
import { formatNaira } from '@/lib/client/format';
import { CG_CREDIT, cleanMessage, cleanText } from '@/app/api/og/_lib/card';
import { cardAmount } from '@/app/api/og/_lib/amount';

/** Gift card design / data version (2 = amount from the chain, 3 = 'Data by CoinGecko API' foot). */
const GIFT_CARD_VERSION = '3';

type Params = Promise<{ pk: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
function cardMeta(sp: Record<string, string | string[] | undefined>) {
  const from = (one(sp.f) ?? '').trim().slice(0, 40) || 'your friend';
  const message = (one(sp.m) ?? '').trim().slice(0, 120) || undefined;
  const n = Number(one(sp.n));
  const ngn = Number.isFinite(n) && n > 0 ? n : undefined;
  return { from, message, ngn };
}

// The preview never trusts ?n=: the amount is the gift key's real USDC at CoinGecko's naira rate (cached 60 s).
// Empty key, RPC trouble, or a key that doesn't look like a Dash gift (wrong SOL, more than the largest Dash) → a generic
// "You've been sent a Dash" card with no amount.
export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const { pk } = await params;
  const sp = await searchParams;
  const from = cleanText(one(sp.f), 24) || 'Your friend';
  const message = cleanMessage(one(sp.m), 80) || undefined;
  const ngn = await cardAmount(pk);
  const title = ngn ? `${from} sent you a Dash: ${formatNaira(ngn)}` : "You've been sent a Dash";
  const description = message ?? `Tap to open. ${CG_CREDIT}.`;
  // Absolute image URL; the gift key and the public f / m params only. v busts WhatsApp's cache on redesign. Never the fragment.
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dashgift.vercel.app';
  const qs = new URLSearchParams({ k: pk, f: from === 'Your friend' ? '' : from, m: message ?? '', v: GIFT_CARD_VERSION });
  const image = `${site}/api/og/gift?${qs}`;
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, url: `/g/${pk}`, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function GiftPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { pk } = await params;
  const sp = await searchParams;
  const { from, message, ngn } = cardMeta(sp);
  const pinLocked = one(sp.p) === '1';
  return (
    <WalletProvider phantomOnly>
      <ClaimFlow mode="real" giftPubkey={pk} from={from} message={message} ngnHint={ngn} pinLocked={pinLocked} />
    </WalletProvider>
  );
}
