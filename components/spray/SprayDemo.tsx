'use client';
// Zero-funds Spray demo (/spray?demo=1): the party screen with pretend guests catching shares. It opens with a few
// already caught, so it is never an empty screen. The QR opens the demo guest (/spray?demo=1&guest=1): a visitor who
// catches there in another tab of this browser shows up here at the top, live.
// Client only: no wallet, no network calls, no transactions.
import { useEffect, useRef, useState } from 'react';
import { HallControls } from './HallControls';
import { PartyScreen, type Catch } from './PartyScreen';
import { isEqualSplit, partyGame } from '@/lib/client/party-stats';
import { DEMO_HEAD_START, DEMO_HOST, DEMO_MESSAGE, DEMO_PRETEND_MAX, DEMO_SHARES, DEMO_TOTAL_NGN, demoBoard, onDemoCatch, type DemoCatch } from '@/lib/client/spray-demo';

const STEP_MS = 3_000;
const REST_MS = 9_000;   // the board is full: hold it, then start over
const IDLE_MS = 20_000;  // pretend guests are done and no visitor came: start over

export function SprayDemo() {
  const [count, setCount] = useState(DEMO_HEAD_START);
  const [visitors, setVisitors] = useState<Array<DemoCatch & { id: number }>>([]);
  const [qr, setQr] = useState('');
  useEffect(() => { setQr(`${window.location.origin}/spray?demo=1&guest=1`); }, []);
  // Each visitor gets their own key, even when two land in the same millisecond, so each one pops on the screen.
  const nextId = useRef(0);
  useEffect(() => onDemoCatch((c) => { const id = ++nextId.current; setVisitors((v) => [{ ...c, id }, ...v]); }), []);

  const n = DEMO_SHARES.length;
  // Pretend guests take the first shares only; the last ones wait for visitors (each visitor also frees no pretend share).
  const pretend = Math.max(0, Math.min(count, DEMO_PRETEND_MAX, n - visitors.length));
  useEffect(() => {
    const full = pretend + visitors.length >= n;
    const idle = !full && pretend >= DEMO_PRETEND_MAX;
    const t = setTimeout(() => {
      if (full || idle) { setVisitors([]); setCount(DEMO_HEAD_START); } else setCount((c) => c + 1);
    }, full ? REST_MS : idle ? IDLE_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [pretend, visitors.length, n]);

  const board = demoBoard(pretend, visitors.map((v) => ({ key: `v${v.id}`, name: v.name, ngn: v.ngn })));
  const caught: Catch[] = board.caught;
  const equal = isEqualSplit(DEMO_SHARES.map(([, ngn]) => ngn));
  const party = partyGame(caught, board.shares, equal, equal ? DEMO_SHARES[0][1] : undefined);
  const left = DEMO_TOTAL_NGN - caught.reduce((a, c) => a + (c.ngn ?? 0), 0);

  return (
    <PartyScreen
      qr={qr} qrLabel="Scan to catch a demo share" message={DEMO_MESSAGE} host={DEMO_HOST} totalNgn={DEMO_TOTAL_NGN} leftNgn={Math.max(0, left)} n={n} caught={caught} party={party} replay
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
