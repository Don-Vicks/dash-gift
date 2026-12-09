'use client';
// Zero-funds Spray demo (/spray?demo=1): the party screen with pretend guests catching shares. It opens with a few
// already caught, so it is never an empty screen. The QR opens the demo guest (/spray?demo=1&guest=1): a visitor who
// catches there in another tab of this browser shows up here at the top, live. If no visitor comes, the pretend guests
// take the last shares too, so the board fills and the finale ("All caught!" and the credits) plays, then it starts over.
// Without a room: client only, no wallet, no network calls, no transactions.
//
// Demo room (/spray?demo=1&room=TOLU40), for filming real phones scanning the TV: the QR carries the room, the last 4
// shares wait for phones (the pretend guests never take them), and this screen reads the room's catches from
// /api/spray-demo/<room> every second (demo names only, no money). The board holds until phones come; once full, the
// finale plays and the room is emptied for the next take.
// Cue mode (&cue=1, with or without a room), for filming: no timers and an empty board. Space lands the next pretend
// guest, F fills the board (the finale), R or 0 starts again; ? or H shows the keys.
import { useCallback, useEffect, useRef, useState } from 'react';
import { HallControls } from './HallControls';
import { PartyScreen, type Catch } from './PartyScreen';
import type { FinaleProps } from './Finale';
import { finaleStats, isEqualSplit, partyGame } from '@/lib/client/party-stats';
import {
  DEMO_HEAD_START, DEMO_HOST, DEMO_MESSAGE, DEMO_RESERVED, DEMO_ROOM_RESERVED, DEMO_SHARES, DEMO_TOTAL_NGN,
  demoBoard, demoPretendMax, demoPretendShares, onDemoCatch, pollDemoRoom, resetDemoRoom, type DemoCatch,
} from '@/lib/client/spray-demo';

const STEP_MS = 3_000;
const REST_MS = 16_000;  // the board is full: the finale plays (the credits roll for 12 s), then it starts over
const WAIT_MS = 6_000;   // pretend guests are done and no visitor came: wait, then they take the visitors' shares too

function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export function SprayDemo({ room = null, cue = false }: { room?: string | null; cue?: boolean }) {
  const n = DEMO_SHARES.length;
  const reserved = room ? DEMO_ROOM_RESERVED : DEMO_RESERVED;
  const pretendMax = demoPretendMax(reserved);
  const start = cue ? 0 : DEMO_HEAD_START;
  const [count, setCount] = useState(start);
  const [late, setLate] = useState(false);
  const [visitors, setVisitors] = useState<Array<DemoCatch & { key: string }>>([]);
  const [qr, setQr] = useState('');
  const [localhost, setLocalhost] = useState(false);
  const [legend, setLegend] = useState(false);
  useEffect(() => {
    setQr(`${window.location.origin}/spray?demo=1&guest=1${room ? `&room=${room}` : ''}`);
    setLocalhost(['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname));
  }, [room]);

  // Without a room: visitors from other tabs of this browser. Each gets their own key, even when two land in the same
  // millisecond, so each one pops. While the finale plays the board is full: a catch then is not added.
  const nextId = useRef(0);
  const fullRef = useRef(false);
  useEffect(() => {
    if (room) return;
    return onDemoCatch((c) => {
      if (fullRef.current) return;
      const id = ++nextId.current;
      setVisitors((v) => [{ ...c, key: `v${id}` }, ...v]);
    });
  }, [room]);

  // With a room: the room's catches, newest first. A reset empties the room; catches from before it (a read already on
  // its way) are dropped by id, so the board does not fill back up with them.
  const seen = useRef(new Set<number>());
  const shown = useRef<number[]>([]);
  useEffect(() => {
    if (!room) return;
    return pollDemoRoom(room, (catches) => {
      const fresh = catches.filter((c) => !seen.current.has(c.id)).sort((a, b) => b.id - a.id).slice(0, DEMO_ROOM_RESERVED);
      if (fresh.map((c) => c.id).join() === shown.current.join()) return;
      shown.current = fresh.map((c) => c.id);
      setVisitors(fresh.map((c) => ({ key: `r${c.id}`, name: c.name, ngn: c.ngn })));
    });
  }, [room]);

  const reset = useCallback(() => {
    if (room) {
      for (const id of shown.current) seen.current.add(id);
      shown.current = [];
      void resetDemoRoom(room);
    }
    setVisitors([]); setCount(start); setLate(false);
  }, [room, start]);

  // Pretend guests take the first shares; the last ones wait for visitors. Without a room, after WAIT_MS with no
  // visitor, the pretend guests take those too; with a room the board holds for the phones.
  const cap = late ? n : pretendMax;
  const pretend = Math.max(0, Math.min(count, cap, n - visitors.length));
  const full = pretend + visitors.length >= n;
  fullRef.current = full;
  useEffect(() => {
    if (cue) return;
    const waiting = !full && pretend >= cap;
    if (waiting && room) return;
    const t = setTimeout(() => {
      if (full) reset();
      else if (waiting) setLate(true);
      else setCount((c) => c + 1);
    }, full ? REST_MS : waiting ? WAIT_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [pretend, visitors.length, full, cap, cue, room, reset]);

  useEffect(() => {
    if (!cue) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === ' ') { e.preventDefault(); setCount((c) => (c >= pretendMax ? c : c + 1)); }
      else if (k === 'f') { setLate(true); setCount(n); }
      else if (k === 'r' || k === '0') reset();
      else if (k === '?' || k === 'h') setLegend((l) => !l);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cue, pretendMax, n, reset]);

  const board = demoBoard(pretend, visitors, reserved);
  const caught: Catch[] = board.caught;
  const equal = isEqualSplit(DEMO_SHARES.map(([, ngn]) => ngn));
  const party = partyGame(caught, board.shares, equal, equal ? DEMO_SHARES[0][1] : undefined);
  const left = DEMO_TOTAL_NGN - caught.reduce((a, c) => a + (c.ngn ?? 0), 0);
  // The finale's times are made up for the demo (the k-th catch at 8 + 6k s); the footer says the guests are pretend.
  // Oldest first: the pretend guests in order, then the visitors as they came.
  const finale: FinaleProps | undefined = full ? {
    stats: finaleStats([
      ...demoPretendShares(pretend, visitors.map((v) => v.ngn), reserved).map(([name, ngn]) => ({ name, ngn })),
      ...[...visitors].reverse().map((v) => ({ name: v.name, ngn: v.ngn })),
    ].map((c, k) => ({ ...c, status: 'caught', caughtAt: 8 + 6 * k, index: k }))),
    host: DEMO_HOST, message: DEMO_MESSAGE, live: false, againHref: '/spray',
  } : undefined;

  const guestHref = `/spray?demo=1&guest=1${room ? `&room=${room}` : ''}`;
  return (
    <>
      <PartyScreen
        qr={qr} qrLabel="Scan to catch a demo share" message={DEMO_MESSAGE} host={DEMO_HOST} totalNgn={DEMO_TOTAL_NGN} leftNgn={Math.max(0, left)} n={n} caught={caught} party={party} replay finale={finale}
        controls={<HallControls />}
        banner={
          <div className="relative z-[4] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-gold px-4 py-2.5 text-center text-sm font-semibold text-accent-foreground" role="note">
            <span>{room
              ? `Demo party screen (room ${room}): pretend guests and pretend money, no money moves. Phones that scan the code join in.`
              : 'Demo party screen: the guests are pretend and no money moves.'}</span>
            <a href={guestHref} className="underline underline-offset-[3px]">Catch one yourself</a>
            <a href="/spray" className="underline underline-offset-[3px]">Make a real Spray</a>
            <a href="/" className="underline underline-offset-[3px]">Dash home</a>
            {localhost ? (
              <span className="rounded-full bg-background/80 px-3 py-0.5 text-xs font-medium text-foreground">
                Phones can&apos;t open localhost. Open this page with your laptop&apos;s network address (e.g. http://192.168.x.x:3125).
              </span>
            ) : null}
          </div>
        }
      />
      {cue && legend ? (
        <div className="fixed bottom-4 right-4 z-[6] rounded-[14px] border border-border bg-card px-4 py-2 text-sm text-foreground" role="note">
          Space: next guest · F: finish · R: reset
        </div>
      ) : null}
    </>
  );
}
