'use client';
// The guest side of the zero-funds Spray demo (/spray?demo=1&guest=1), what a guest sees after scanning the party
// screen: type a name, tap a falling note to catch a share (the same SprayCatch as a real Spray), then the same receiver screens as /demo with that share's amount. When the
// simulated claim passes, the name appears on the demo party screen if it is open in another tab of this browser.
// No wallet, no money, no transactions: the claim is the /demo simulation on Solana mainnet.
// `late` (/spray?demo=1&guest=1&late=1): what a guest who scans after the last share sees, with the pretend party's board.
import { useCallback, useState } from 'react';
import { BottomActions, Button, Caption, CgCredit, Field, LinkButton, Note, Screen, Wordmark, inputCls } from '@/components/ui';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { GuestBoard } from './GuestBoard';
import { SprayCatch, type CatchResult } from './SprayCatch';
import { crownOf } from '@/lib/client/party-stats';
import { formatNaira } from '@/lib/client/format';
import { DEMO_HOST, DEMO_MESSAGE, DEMO_SHARES, DEMO_TOTAL_NGN, announceDemoCatch, demoShareFor } from '@/lib/client/spray-demo';
import { SPRAY_NAME_MAX, cleanName } from '@/lib/client/spray';

type Step = 'name' | 'air' | 'claim';

// The pretend party's full board, newest first (DEMO_SHARES is in the order the pretend guests caught).
const LATE_ROWS = DEMO_SHARES.map(([name, ngn]) => ({ key: name, name, ngn: ngn as number | null })).reverse();

export function SprayDemoGuest({ late = false }: { late?: boolean }) {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [ngn, setNgn] = useState<number | null>(null);

  // The pretend lookup: her demo share (the same amount every time for the same name), and the other demo shares to
  // roll through. A short wait, like a real lookup.
  const catchIt = useCallback(() => new Promise<CatchResult>((resolve) => {
    const mine = ngn ?? demoShareFor(cleanName(name));
    setTimeout(() => resolve({ ok: true, ngn: mine, big: false, pool: DEMO_SHARES.map(([, n]) => n).filter((n) => n !== mine) }), 300);
  }), [ngn, name]);

  const banner = (
    <div className="rounded-[14px] bg-gold px-4 py-2.5 text-sm font-semibold text-accent-foreground" role="note">
      Demo Spray · pretend party, no money moves. <a href="/spray?demo=1" className="underline underline-offset-[3px]">Party screen</a>
    </div>
  );

  const wrap = (children: React.ReactNode) => (
    <Screen>
      {banner}
      <a href="/" aria-label="Dash home" className="mt-3 self-start"><Wordmark><span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">Spray</span></Wordmark></a>
      {children}
    </Screen>
  );

  if (late) {
    return wrap(<>
      <h1 className="title mt-6">All caught!</h1>
      <p className="mt-2 text-muted-foreground">You were a bit late this time. See who caught what:</p>
      <GuestBoard rows={LATE_ROWS} n={DEMO_SHARES.length} leftNgn={0} crownKey={crownOf(LATE_ROWS)?.key} />
      <BottomActions>
        <LinkButton href="/spray">Spray at your own party</LinkButton>
        <LinkButton variant="ghost" href="/spray?demo=1&guest=1">See how it works</LinkButton>
      </BottomActions>
    </>);
  }

  if (step === 'air') {
    return wrap(<SprayCatch catchIt={catchIt} onMiss={() => setStep('name')} onCollect={() => setStep('claim')} message={DEMO_MESSAGE} host={DEMO_HOST} />);
  }

  if (step === 'claim' && ngn != null) {
    const who = cleanName(name);
    return (
      <ClaimFlow mode="demo" from={DEMO_HOST} message={DEMO_MESSAGE} demoNgn={ngn}
        onDemoDone={() => announceDemoCatch({ name: who, ngn })} />
    );
  }

  return wrap(
    <>
      <h1 className="title mt-6">{DEMO_MESSAGE}</h1>
      <p className="mt-2 text-muted-foreground">{DEMO_HOST} is spraying {formatNaira(DEMO_TOTAL_NGN)}. First come, first served.</p>
      <Caption className="mt-1"><CgCredit /></Caption>
      <form className="mt-6 flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        const who = cleanName(name);
        if (!who) return;
        setNgn(demoShareFor(who));
        setStep('air');
      }}>
        <Field label="Your name (on the party screen)" htmlFor="guest-name">
          <input id="guest-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={SPRAY_NAME_MAX} autoComplete="given-name" placeholder="Amaka" />
        </Field>
        <Note>In a real Spray, anyone with the link can catch a share, like cash thrown at a party. Here the party is pretend.</Note>
        <BottomActions><Button type="submit" disabled={!cleanName(name)}>Catch a share</Button></BottomActions>
      </form>
    </>,
  );
}
