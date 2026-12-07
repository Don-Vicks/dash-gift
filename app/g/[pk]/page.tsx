import type { Metadata } from 'next';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { WalletProvider } from '@/components/WalletProvider';
import { formatNaira } from '@/lib/client/format';
import { OG_VERSION } from '@/app/api/og/_lib/card';

type Params = Promise<{ pk: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
function cardMeta(sp: Record<string, string | string[] | undefined>) {
  const from = (one(sp.f) ?? '').trim().slice(0, 40) || 'Someone';
  const message = (one(sp.m) ?? '').trim().slice(0, 120) || undefined;
  const n = Number(one(sp.n));
  const ngn = Number.isFinite(n) && n > 0 ? n : undefined;
  return { from, message, ngn };
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const { pk } = await params;
  const sp = await searchParams;
  const { from, message, ngn } = cardMeta(sp);
  const title = ngn ? `${from} sent you a Dash: ${formatNaira(ngn)}` : `${from} sent you a Dash`;
  const description = message ?? 'Tap to open. Prices by CoinGecko.';
  // Absolute image URL; only the public f / m / n params. v busts WhatsApp's cache on redesign. Never the fragment.
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dashgift.vercel.app';
  const qs = new URLSearchParams({ f: one(sp.f) ?? '', m: one(sp.m) ?? '', n: one(sp.n) ?? '', v: OG_VERSION });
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
