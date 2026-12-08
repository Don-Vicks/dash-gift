import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter, Fraunces } from 'next/font/google';
import './globals.css';

// latin-ext carries ₦ (U+20A6) in all three faces (checked in pre-flight).
const bricolage = Bricolage_Grotesque({ subsets: ['latin', 'latin-ext'], axes: ['opsz'], variable: '--font-bricolage', display: 'swap' });
const inter = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-inter', display: 'swap' });
const fraunces = Fraunces({ subsets: ['latin', 'latin-ext'], weight: ['600', '700'], variable: '--font-fraunces', display: 'swap' });

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://dashgift.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: 'Dash: send ₦20,000 of anything as a link', template: '%s · Dash' },
  description: 'They pick dollars, Solana coin, Apple shares or a safe coin, priced live in naira by CoinGecko. They get at least that value, or nothing moves.',
  applicationName: 'Dash',
  openGraph: {
    type: 'website',
    siteName: 'Dash',
    title: 'Dash: send ₦20,000 of anything as a link',
    description: 'Priced live in naira by CoinGecko. At least that value, or nothing moves.',
    url: SITE,
  },
  twitter: { card: 'summary_large_image' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FBF6EC' },
    { media: '(prefers-color-scheme: dark)', color: '#0E1612' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${bricolage.variable} ${inter.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh bg-background text-foreground antialiased">{children}</body>
    </html>
  );
}
