import type { Metadata } from 'next';
import { WalletProvider } from '@/components/WalletProvider';
import { SpraySkin } from '@/components/spray/SpraySkin';
import { SprayTv } from '@/components/spray/SprayTv';
import { SprayGuest } from '@/components/spray/SprayGuest';
import { CG_CREDIT, cleanMessage, cleanText } from '@/app/api/og/_lib/card';
import { SPRAY_CARD_VERSION } from '@/app/api/og/_lib/spray';

type Params = Promise<{ pk: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// The link card. No chain read here: guests (and the party screen) load this page all night, so the title is built from
// the public f / m params only and never names an amount (?n= is the link's, and can be forged). The live amount is in
// the og:image (/api/og/spray), which reads the chain and which only the chat app's crawler fetches. Never the fragment.
export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const { pk } = await params;
  const sp = await searchParams;
  const host = cleanText(one(sp.f), 24);
  const message = cleanMessage(one(sp.m), 60) || undefined;
  const title = host ? `${host} is spraying at the party` : "You're invited to a Spray";
  const description = message ?? `Open it, type your name and catch a share. ${CG_CREDIT}.`;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dashgift.vercel.app';
  const qs = new URLSearchParams({ e: pk, f: host, m: message ?? '', v: SPRAY_CARD_VERSION });
  const image = `${site}/api/og/spray?${qs}`;
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
    openGraph: { title, description, url: `/s/${pk}`, images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

// /s/<envelope>?f=<host>&m=<message>&n=<₦ total>&c=<shares>#<seed>; &tv=1 = the party screen, else a guest catching a share.
export default async function SprayPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { pk } = await params;
  const sp = await searchParams;
  const meta = {
    host: one(sp.f)?.slice(0, 40), message: one(sp.m)?.slice(0, 80),
    ngn: Number(one(sp.n)) || undefined, shares: Math.min(10, Math.max(1, Number(one(sp.c)) || 10)),
  };
  if (one(sp.tv) === '1') return <SpraySkin><SprayTv pk={pk} {...meta} /></SpraySkin>;
  return <WalletProvider phantomOnly><SpraySkin><SprayGuest pk={pk} {...meta} /></SpraySkin></WalletProvider>;
}
