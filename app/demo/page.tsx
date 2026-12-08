import type { Metadata } from 'next';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { OG_VERSION } from '../api/og/_lib/card';

const OG_TITLE = 'Demo: Victor sent you a Dash';
const OG_DESC = 'A demo, no money moves. Priced live in naira by CoinGecko.';
const OG_IMAGE = `/api/og/demo?v=${OG_VERSION}`; // made absolute by metadataBase in app/layout.tsx

export const metadata: Metadata = {
  title: 'Try a demo gift',
  description: 'No wallet, no money. The real claim, simulated on Solana mainnet behind the same screens.',
  // openGraph replaces the layout's whole object, so type and siteName are repeated here.
  openGraph: { type: 'website', siteName: 'Dash', title: OG_TITLE, description: OG_DESC, url: '/demo', images: [{ url: OG_IMAGE, width: 1200, height: 630 }] },
  twitter: { card: 'summary_large_image', title: OG_TITLE, description: OG_DESC, images: [OG_IMAGE] },
};

// Same receiver screens, driven by /api/claim/plan with stand_in: true. No wallet, no money.
export default function DemoPage() {
  return <ClaimFlow mode="demo" from="Victor" message="Merry Christmas Mum" />;
}
