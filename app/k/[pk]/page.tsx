import type { Metadata } from 'next';
import { KeptGift } from '@/components/claim/KeptGift';

export const metadata: Metadata = { title: 'Your gift', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Params = Promise<{ pk: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function KeptPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { pk } = await params;
  const sp = await searchParams;
  return <KeptGift pk={pk} from={one(sp.f)?.slice(0, 40)} pickId={one(sp.p)} />;
}
