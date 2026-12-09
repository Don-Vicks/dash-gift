'use client';
// The guest side of the zero-funds Spray demo (/spray?demo=1&guest=1), what a guest sees after scanning the party
// screen: type a name, tap a falling note to catch a share (the same SprayCatch as a real Spray), then the same receiver screens as /demo with that share's amount. When the
// simulated claim passes, the name appears on the demo party screen if it is open in another tab of this browser.
// With a demo room (&room=TOLU40, from the QR of /spray?demo=1&room=TOLU40), tapping the note catches the room's next
// kept share through /api/spray-demo/<room> (demo names only), so the name shows on that party screen within a second
// after the note flips (the room holds the catch back until then), like a real Spray. If the room can't be reached she still gets a demo share; if every kept
// share is taken she sees 'All caught!'.
// No wallet, no money, no transactions: the claim is the /demo simulation on Solana mainnet.
// `late` (/spray?demo=1&guest=1&late=1): what a guest who scans after the last share sees, with the pretend party's board.
import { useCallback, useState } from 'react';
import { BottomActions, Button, Caption, CgCredit, Field, LinkButton, Note, Screen, Wordmark, inputCls } from '@/components/ui';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { GuestBoard } from './GuestBoard';
import { SprayCatch, type CatchResult } from './SprayCatch';
import { crownOf } from '@/lib/client/party-stats';
import { formatNaira } from '@/lib/client/format';
import { DEMO_HOST, DEMO_MESSAGE, DEMO_SHARES, DEMO_TOTAL_NGN, announceDemoCatch, demoShareFor, joinDemoRoom } from '@/lib/client/spray-demo';
import { SPRAY_NAME_MAX, cleanName } from '@/lib/client/spray';

type Step = 'name' | 'air' | 'claim' | 'full';

// The pretend party's full board, newest first (DEMO_SHARES is in the order the pretend guests caught).
const LATE_ROWS = DEMO_SHARES.map(([name, ngn]) => ({ key: name, name, ngn: ngn as number | null })).reverse();

export function SprayDemoGuest({ late = false, room = null }: { late?: boolean; room?: string | null }) {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [ngn, setNgn] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);

  // The pretend lookup: her demo share (the same amount every time for the same name), and the other demo shares to
  // roll through. A short wait, like a real lookup. In a room, the room hands out the share instead.
  const catchIt = useCallback(async (): Promise<CatchResult> => {
    const who = cleanName(name);
    const result = (mine: number): CatchResult => ({ ok: true, ngn: mine, big: false, pool: DEMO_SHARES.map(([, n]) => n).filter((n) => n !== mine) });
    if (room) {
      try {
        const r = await joinDemoRoom(room, who);
        if ('full' in r) return { ok: false, status: 'gone' };
        setNgn(r.ngn);
        return result(r.ngn);
      } catch {
        setOffline(true);
      }
    }
    const mine = demoShareFor(who);
    setNgn(mine);
    await new Promise((res) => setTimeout(res, 300));
    return result(mine);
  }, [name, room]);

  const banner = (
    <div className="rounded-[14px] bg-gold px-4 py-2.5 text-sm font-semibold text-accent-foreground" role="note">
      Demo Spray · pretend party, no money moves. <a href={room ? `/spray?demo=1&room=${room}` : '/spray?demo=1'} className="underline underline-offset-[3px]">Party screen</a>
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

  if (step === 'full') {
    return wrap(<>
      <h1 className="title mt-6">All caught!</h1>
      <p className="mt-2 text-muted-foreground">Every demo share has been caught. See how a real Spray works:</p>
      <BottomActions>
        <LinkButton href="/spray">Make a real Spray</LinkButton>
      </BottomActions>
    </>);
  }

  if (step === 'air') {
    return wrap(<>
      <SprayCatch catchIt={catchIt} onMiss={(st) => setStep(st === 'gone' ? 'full' : 'name')} onCollect={() => setStep('claim')} message={DEMO_MESSAGE} host={DEMO_HOST} />
      {room && !offline ? null : (
        <Caption className="mt-2 text-center">
          {room
            ? "Couldn't reach the party screen, so your name won't show there. You still get a demo share."
            : "Your name shows on the demo party screen only if it's open in this same browser. At a real Spray it shows on any screen."}
        </Caption>
      )}
    </>);
  }

  if (step === 'claim' && ngn != null) {
    const who = cleanName(name);
    // In a room, the room already has her name; otherwise tell a party screen in another tab of this browser.
    return (
      <ClaimFlow mode="demo" from={DEMO_HOST} message={DEMO_MESSAGE} demoNgn={ngn}
        onDemoDone={room ? undefined : () => announceDemoCatch({ name: who, ngn })} />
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
        setNgn(null);
        setOffline(false);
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
