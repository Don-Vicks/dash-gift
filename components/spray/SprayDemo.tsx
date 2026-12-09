'use client';
// Zero-funds Spray demo (/spray?demo=1): the party screen with pretend guests catching shares. It opens with a few
// already caught, so it is never an empty screen. The QR opens the demo guest (/spray?demo=1&guest=1): a visitor who
// catches there in another tab of this browser shows up here at the top, live. If no visitor comes, the pretend guests
// take the last shares too, so the board fills and the finale ("All caught!" and the credits) plays, then it starts over.
// Client only: no wallet, no network calls, no transactions.
import { useEffect, useRef, useState } from 'react';
import { HallControls } from './HallControls';
import { PartyScreen, type Catch } from './PartyScreen';
import type { FinaleProps } from './Finale';
import { finaleStats, isEqualSplit, partyGame } from '@/lib/client/party-stats';
import { DEMO_HEAD_START, DEMO_HOST, DEMO_MESSAGE, DEMO_PRETEND_MAX, DEMO_SHARES, DEMO_TOTAL_NGN, demoBoard, demoPretendShares, onDemoCatch, type DemoCatch } from '@/lib/client/spray-demo';

const STEP_MS = 3_000;
const REST_MS = 16_000;  // the board is full: the finale plays (the credits roll for 12 s), then it starts over
const WAIT_MS = 6_000;   // pretend guests are done and no visitor came: wait, then they take the visitors' shares too

export function SprayDemo() {
  const [count, setCount] = useState(DEMO_HEAD_START);
  const [late, setLate] = useState(false);
  const [visitors, setVisitors] = useState<Array<DemoCatch & { id: number }>>([]);
  const [qr, setQr] = useState('');
  useEffect(() => { setQr(`${window.location.origin}/spray?demo=1&guest=1`); }, []);
  // Each visitor gets their own key, even when two land in the same millisecond, so each one pops on the screen.
  // While the finale plays the board is full: a catch then is not added (it would push a pretend guest off the credits).
  const nextId = useRef(0);
  const fullRef = useRef(false);
  useEffect(() => onDemoCatch((c) => {
    if (fullRef.current) return;
    const id = ++nextId.current;
    setVisitors((v) => [{ ...c, id }, ...v]);
  }), []);

  const n = DEMO_SHARES.length;
  // Pretend guests take the first shares; the last ones wait for visitors (each visitor also frees no pretend share).
  // After WAIT_MS with no visitor, the pretend guests take those too.
  const cap = late ? n : DEMO_PRETEND_MAX;
  const pretend = Math.max(0, Math.min(count, cap, n - visitors.length));
  const full = pretend + visitors.length >= n;
  fullRef.current = full;
  useEffect(() => {
    const waiting = !full && pretend >= cap;
    const t = setTimeout(() => {
      if (full) { setVisitors([]); setCount(DEMO_HEAD_START); setLate(false); }
      else if (waiting) setLate(true);
      else setCount((c) => c + 1);
    }, full ? REST_MS : waiting ? WAIT_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [pretend, visitors.length, full, cap]);

  const board = demoBoard(pretend, visitors.map((v) => ({ key: `v${v.id}`, name: v.name, ngn: v.ngn })));
  const caught: Catch[] = board.caught;
  const equal = isEqualSplit(DEMO_SHARES.map(([, ngn]) => ngn));
  const party = partyGame(caught, board.shares, equal, equal ? DEMO_SHARES[0][1] : undefined);
  const left = DEMO_TOTAL_NGN - caught.reduce((a, c) => a + (c.ngn ?? 0), 0);
  // The finale's times are made up for the demo (the k-th catch at 8 + 6k s); the footer says the guests are pretend.
  // Oldest first: the pretend guests in order, then the visitors as they came.
  const finale: FinaleProps | undefined = full ? {
    stats: finaleStats([
      ...demoPretendShares(pretend, visitors.map((v) => v.ngn)).map(([name, ngn]) => ({ name, ngn })),
      ...[...visitors].reverse().map((v) => ({ name: v.name, ngn: v.ngn })),
    ].map((c, k) => ({ ...c, status: 'caught', caughtAt: 8 + 6 * k, index: k }))),
    host: DEMO_HOST, message: DEMO_MESSAGE, live: false, againHref: '/spray',
  } : undefined;

  return (
    <PartyScreen
      qr={qr} qrLabel="Scan to catch a demo share" message={DEMO_MESSAGE} host={DEMO_HOST} totalNgn={DEMO_TOTAL_NGN} leftNgn={Math.max(0, left)} n={n} caught={caught} party={party} replay finale={finale}
      controls={<HallControls />}
      banner={
        <div className="relative z-[4] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-gold px-4 py-2.5 text-center text-sm font-semibold text-accent-foreground" role="note">
          <span>Demo party screen: the guests are pretend and no money moves.</span>
          <a href="/spray?demo=1&guest=1" className="underline underline-offset-[3px]">Catch one yourself</a>
          <a href="/spray" className="underline underline-offset-[3px]">Make a real Spray</a>
          <a href="/" className="underline underline-offset-[3px]">Dash home</a>
        </div>
      }
    />
  );
}
