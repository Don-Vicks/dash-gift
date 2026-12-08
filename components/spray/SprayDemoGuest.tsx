'use client';
// The guest side of the zero-funds Spray demo (/spray?demo=1&guest=1), what a guest sees after scanning the party
// screen: type a name, catch a share, then the same receiver screens as /demo with that share's amount. When the
// simulated claim passes, the name appears on the demo party screen if it is open in another tab of this browser.
// No wallet, no money, no transactions: the claim is the /demo simulation on Solana mainnet.
import { useState } from 'react';
import { BottomActions, Button, Caption, CgCredit, Field, Note, Screen, Skeleton, Wordmark, inputCls } from '@/components/ui';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { formatNaira } from '@/lib/client/format';
import { DEMO_HEAD_START, DEMO_HOST, DEMO_MESSAGE, DEMO_TOTAL_NGN, announceDemoCatch, demoShareFor } from '@/lib/client/spray-demo';
import { SPRAY_NAME_MAX, cleanName } from '@/lib/client/spray';

type Step = 'name' | 'catching' | 'claim';

export function SprayDemoGuest() {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [ngn, setNgn] = useState<number | null>(null);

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

  if (step === 'catching') {
    return wrap(
      <div className="flex flex-1 flex-col items-center justify-center gap-3" aria-live="polite">
        <Skeleton className="h-12 w-48" />
        <p className="text-sm text-muted-foreground">Catching a share</p>
      </div>,
    );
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
        setNgn(demoShareFor(who, DEMO_HEAD_START));
        setStep('catching');
        setTimeout(() => setStep('claim'), 1_400);
      }}>
        <Field label="Your name (on the party screen)" htmlFor="guest-name">
          <input id="guest-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={SPRAY_NAME_MAX} autoComplete="given-name" placeholder="Ada" />
        </Field>
        <Note>In a real Spray, anyone with the link can catch a share, like cash thrown at a party. Here the party is pretend.</Note>
        <BottomActions><Button type="submit" disabled={!cleanName(name)}>Catch a share</Button></BottomActions>
      </form>
    </>,
  );
}
