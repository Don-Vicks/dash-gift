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
// The <noscript> steps are plain server HTML, so a reader without JavaScript (or a crawler) still learns what /demo does.
export default function DemoPage() {
  return (
    <>
      <noscript>
        <div style={{ maxWidth: 560, margin: '0 auto', padding: 20 }}>
          <h1>Try a demo gift</h1>
          <p>This page needs JavaScript. With it on, you see what a receiver sees, with no wallet and no money:</p>
          <ol>
            <li>Open a demo gift in naira from Victor.</li>
            <li>Pick dollars, Solana coin, Apple shares, gold or another choice, each priced live in naira by CoinGecko.</li>
            <li>See the promise: you get at least that value, less a 1.5% buffer, or nothing happens.</li>
            <li>Watch the real claim run as a simulation on Solana mainnet. Nothing is sent.</li>
          </ol>
        </div>
      </noscript>
      <ClaimFlow mode="demo" from="Victor" message="Merry Christmas Mum" />
    </>
  );
}
