import type { Metadata } from 'next';
import { WalletProvider } from '@/components/WalletProvider';
import { SpraySkin } from '@/components/spray/SpraySkin';
import { SprayTv } from '@/components/spray/SprayTv';
import { SprayGuest } from '@/components/spray/SprayGuest';

export const metadata: Metadata = { title: 'Spray', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// /s/<envelope>?f=<host>&m=<message>&n=<₦ total>&c=<shares>#<seed>; &tv=1 = the party screen, else a guest catching a share.
export default async function SprayPage({ params, searchParams }: { params: Promise<{ pk: string }>; searchParams: Search }) {
  const { pk } = await params;
  const sp = await searchParams;
  const meta = {
    host: one(sp.f)?.slice(0, 40), message: one(sp.m)?.slice(0, 80),
    ngn: Number(one(sp.n)) || undefined, shares: Math.min(10, Math.max(1, Number(one(sp.c)) || 10)),
  };
  if (one(sp.tv) === '1') return <SpraySkin><SprayTv pk={pk} {...meta} /></SpraySkin>;
  return <WalletProvider phantomOnly><SpraySkin><SprayGuest pk={pk} {...meta} /></SpraySkin></WalletProvider>;
}
