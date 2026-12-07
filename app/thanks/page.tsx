// Landing page for the thank-you receipt link. WhatsApp reads the og:image from here; people land on the home page.
import type { Metadata } from 'next';
import Link from 'next/link';
import { OG_VERSION } from '../api/og/_lib/card';

type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const sp = await searchParams;
  const qs = new URLSearchParams({ w: one(sp.w), n: one(sp.n), p: one(sp.p), v: OG_VERSION });
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dashgift.vercel.app';
  const image = `${site}/api/og/receipt?${qs}`;
  const who = one(sp.w).slice(0, 24) || 'They';
  const title = `${who} got your Dash`;
  return {
    title: { absolute: title },
    description: 'Send ₦20,000 of anything as a link.',
    robots: { index: false, follow: false },
    openGraph: { title, description: 'Send ₦20,000 of anything as a link.', images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}

export default function Thanks() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Thank you, from Dash</h1>
      <Link href="/" className="font-semibold text-primary underline">Send a Dash of your own</Link>
    </main>
  );
}
