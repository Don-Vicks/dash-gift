import type { Metadata } from 'next';
import { WalletProvider } from '@/components/WalletProvider';
import { SpraySkin } from '@/components/spray/SpraySkin';
import { SpraySetup } from '@/components/spray/SpraySetup';
import { SprayDemo } from '@/components/spray/SprayDemo';
import { SprayDemoGuest } from '@/components/spray/SprayDemoGuest';
import { SprayReadyDemo } from '@/components/spray/SprayReady';
import { DEMO_HOST, DEMO_MESSAGE, DEMO_SHARES, DEMO_TOTAL_NGN, demoRoomFrom } from '@/lib/client/spray-demo';

export const metadata: Metadata = { title: 'Spray at the party' };

// Plain server HTML, so a reader without JavaScript (or a crawler) still learns what Spray does.
const STEPS = (
  <noscript>
    <div style={{ maxWidth: 560, margin: '0 auto', padding: 20 }}>
      <h1>Spray at the party</h1>
      <p>This page needs JavaScript. With it on:</p>
      <ol>
        <li>The host sets a naira total and how many shares, then approves it in their wallet once or twice.</li>
        <li>Dash makes one link. The host puts it in the group chat or shows its QR code on the TV.</li>
        <li>Each guest opens the link, types a name and catches the next free share, first come first served.</li>
        <li>The TV screen shows each name as they catch one. To see it with pretend guests and no money, open /spray?demo=1.</li>
        <li>To see the host&apos;s &lsquo;Your Spray is ready&rsquo; screen with demo links, open /spray?demo=1&amp;ready=1.</li>
      </ol>
    </div>
  </noscript>
);

type Search = Promise<Record<string, string | string[] | undefined>>;

// /spray?demo=1 is the zero-funds party screen: simulated guests, no wallet, no transactions.
// /spray?demo=1&guest=1 is the guest side of that demo: catch a pretend share, then the /demo claim simulation.
// /spray?demo=1&guest=1&late=1 is that guest arriving after the last share: the 'All caught!' board.
// &room=TOLU40 on the party screen or the demo guest joins a demo room, so real phones that scan the TV show up on it.
// &cue=1 on the party screen is cue mode for filming: no timers, keyboard cues (Space, F, R).
// /spray?demo=1&ready=1 is the host's 'Your Spray is ready' share screen with the demo values and zero-funds demo links.
export default async function SprayPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const room = demoRoomFrom(typeof sp.room === 'string' ? sp.room : null);
  if (sp.demo === '1' && sp.guest === '1' && sp.late === '1') return <SpraySkin><SprayDemoGuest late /></SpraySkin>;
  if (sp.demo === '1' && sp.guest === '1') return <SpraySkin><SprayDemoGuest room={room} /></SpraySkin>;
  if (sp.demo === '1' && sp.ready === '1') {
    return <SpraySkin><SprayReadyDemo host={DEMO_HOST} message={DEMO_MESSAGE} ngn={DEMO_TOTAL_NGN} shares={DEMO_SHARES.length} /></SpraySkin>;
  }
  if (sp.demo === '1') return <>{STEPS}<SpraySkin><SprayDemo room={room} cue={sp.cue === '1'} /></SpraySkin></>;
  return <>{STEPS}<WalletProvider><SpraySkin><SpraySetup /></SpraySkin></WalletProvider></>;
}
