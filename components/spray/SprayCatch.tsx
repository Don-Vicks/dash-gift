'use client';
// The guest's catch on the phone (live and demo): ₦1,000 notes fall, she taps one (or "Catch one for me"), it flies to
// the middle and flips, its face rolls through the other shares' amounts and lands on hers. No amount shows until the
// parent's catchIt has found a funded share this link opens; a miss drops the note and hands back to the parent.
// Reduced motion: the notes stand still and only the button catches; the amount fades in with no flip and no roll.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Confetti } from '@/components/Confetti';
import { Button } from '@/components/ui';
import { formatNaira } from '@/lib/client/format';
import { rollSequence } from '@/lib/client/party-stats';

export type CatchMiss = 'filling' | 'gone' | 'mismatch';
/** ok: her share's naira amount (null with no rate), whether it is the biggest of a Lucky split, and the other shares' amounts to roll through. */
export type CatchResult = { ok: true; ngn: number | null; big: boolean; pool: number[] } | { ok: false; status: CatchMiss };

const NOTES = [
  { left: '6%', dur: 7, delay: -1.2, spin: 16, rest: '4%' },
  { left: '52%', dur: 9, delay: -5.5, spin: 10, rest: '14%' },
  { left: '28%', dur: 8, delay: -3.4, spin: 22, rest: '26%' },
  { left: '60%', dur: 7.5, delay: -0.6, spin: 14, rest: '36%' },
  { left: '2%', dur: 9.5, delay: -7, spin: 26, rest: '44%' },
  { left: '40%', dur: 8.5, delay: -6.4, spin: 18, rest: '2%' },
];
const FLIP_MS = 450;
const MIN_ROLL_MS = 1_200; // from the tap to the amount landing
const DROP_MS = 300;
const CARD_W = 132, CARD_H = 64;

type Phase = 'air' | 'catching' | 'reveal' | 'drop';

export function SprayCatch(p: {
  catchIt: () => Promise<CatchResult>;
  onMiss: (status: CatchMiss) => void;
  onCollect: () => void;
  message?: string;
  host: string;
}) {
  const [phase, setPhase] = useState<Phase>('air');
  const [reduced, setReduced] = useState(false);
  const [count, setCount] = useState(NOTES.length);
  const [held, setHeld] = useState<number | null>(null);
  const [card, setCard] = useState<{ x: number; y: number; fx: number; fy: number; cx: number; cy: number } | null>(null);
  const [face, setFace] = useState<{ v: number | null; n: number } | null>(null);
  const [won, setWon] = useState<{ ngn: number | null; big: boolean } | null>(null);
  const caught = useRef(false);
  const alive = useRef(true);
  const timers = useRef<number[]>([]);
  const floor = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const noteEls = useRef<Array<HTMLDivElement | null>>([]);
  const { catchIt, onMiss } = p;

  useEffect(() => {
    alive.current = true;
    setReduced(!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    setCount(window.innerWidth < 360 ? 4 : NOTES.length);
    const t = timers.current;
    return () => { alive.current = false; t.forEach((id) => clearTimeout(id)); };
  }, []);

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(() => { if (alive.current) fn(); }, ms)); };

  const catchNote = useCallback(async (tapped: number | null) => {
    if (caught.current || !floor.current || !spot.current) return;
    caught.current = true;
    const t0 = performance.now();
    const fl = floor.current.getBoundingClientRect();
    const sp = spot.current.getBoundingClientRect();
    const tx = sp.left + sp.width / 2 - fl.left, ty = sp.top + sp.height / 2 - fl.top;
    // Start the card where the note was. The button picks the note nearest the middle that is on screen.
    let from: { cx: number; cy: number } | null = null, idx: number | null = null;
    if (!reduced) {
      const candidates = tapped != null ? [tapped] : noteEls.current.map((_, i) => i);
      let best = Infinity;
      for (const i of candidates) {
        const el = noteEls.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2 - fl.left, cy = r.top + r.height / 2 - fl.top;
        if (tapped == null && (cy < 0 || cy > fl.height)) continue;
        const d = Math.hypot(cx - tx, cy - ty);
        if (d < best) { best = d; from = { cx, cy }; idx = i; }
      }
    }
    const c = from ?? { cx: tx, cy: ty };
    setHeld(idx);
    setCard({ x: c.cx - CARD_W / 2, y: c.cy - CARD_H / 2, fx: tx - c.cx, fy: ty - c.cy, cx: tx, cy: ty });
    setPhase('catching');

    let r: CatchResult;
    try { r = await catchIt(); } catch { r = { ok: false, status: 'filling' }; }
    if (!alive.current) return;
    if (!r.ok) {
      const status = r.status;
      setPhase('drop');
      later(() => onMiss(status), DROP_MS);
      return;
    }
    const ngn = r.ngn != null && Number.isFinite(r.ngn) ? r.ngn : null;
    const win = { ngn, big: r.big };
    const settle = () => {
      setFace((f) => ({ v: ngn, n: (f?.n ?? 0) + 1 }));
      setWon(win);
      setPhase('reveal');
      try { navigator.vibrate?.([15, 40, 15, 40, 90]); } catch { /* not supported */ }
    };
    const elapsed = performance.now() - t0;
    if (reduced) { settle(); return; }
    const seq = ngn != null ? rollSequence(Math.round(ngn), r.pool) : [0];
    if (seq.length < 2) { later(settle, Math.max(0, FLIP_MS - elapsed)); return; }
    // Spread the roll so the amount lands no sooner than MIN_ROLL_MS after the tap.
    const tick = Math.max(80, (MIN_ROLL_MS - elapsed) / (seq.length - 1));
    seq.slice(0, -1).forEach((v, i) => later(() => setFace({ v, n: i + 1 }), i * tick));
    later(settle, (seq.length - 1) * tick);
  }, [catchIt, onMiss, reduced]);

  const amount = won?.ngn ?? null;
  const live = phase === 'catching' ? 'Catching a note' : phase === 'reveal' ? (amount != null ? `You caught ${formatNaira(amount)}!` : 'You caught a share!') : '';

  return (
    <div ref={floor} className="relative -mx-5 mt-2 flex flex-1 flex-col overflow-hidden px-5">
      <div className={`notes dance${phase === 'reveal' ? ' away' : ''}`} aria-hidden>
        {NOTES.slice(0, count).map((n, i) => (
          <div key={i} className="note-lane">
            <div ref={(el) => { noteEls.current[i] = el; }}
              className={`note-n${i % 3 === 1 ? ' paper' : ''}${!reduced && phase === 'air' ? ' catchable' : ''}${held === i ? ' held' : ''}`}
              style={{ left: n.left, '--dur': `${n.dur}s`, '--delay': `${n.delay}s`, '--spin': `${n.spin}deg`, '--rest-top': n.rest } as CSSProperties}
              onClick={() => { if (!reduced) void catchNote(i); }}>₦1,000</div>
          </div>
        ))}
      </div>

      {card ? (
        <div className={`flip-wrap${phase === 'drop' ? ' dropped' : ''}`} aria-hidden>
          <div className="flip-card" style={{ left: card.x, top: card.y, '--fx': `${card.fx}px`, '--fy': `${card.fy}px` } as CSSProperties}>
            <div className="flip-face flip-front">₦1,000</div>
            <div className="flip-face flip-back">
              <span key={face?.n ?? 0} className="digit-roll">{face ? (face.v != null ? formatNaira(face.v) : 'Yours!') : '₦ …'}</span>
            </div>
          </div>
        </div>
      ) : null}
      {phase === 'reveal' && card ? (
        <div className="pointer-events-none absolute z-[3] h-[360px] w-[360px]" style={{ left: card.cx - 180, top: card.cy - 108 }}><Confetti /></div>
      ) : null}

      <p className="sr-only" aria-live="polite">{live}</p>
      <div className="pointer-events-none relative z-[2] flex flex-1 flex-col">
        <div ref={spot} className="mx-auto mt-[4vh] h-[141px] w-[290px] shrink-0" />
        {phase === 'reveal' && won ? (
          <div className="enter mt-6 flex flex-1 flex-col text-center">
            <h1 className="title-xl text-gold">{amount != null ? `You caught ${formatNaira(amount)}!` : 'You caught a share!'}</h1>
            <p className="mt-2 text-lg font-semibold">{p.message ? `at ${p.message}` : `${p.host} is spraying`}</p>
            {won.big ? <span className="mx-auto mt-3 rounded-full bg-gold px-3 py-1 text-sm font-bold text-accent-foreground">The big one!</span> : null}
            <p className="mt-4 text-muted-foreground">Collect it now. It&apos;s yours once you collect it, and your name goes on the party screen.</p>
            <div className="pointer-events-auto mt-auto pt-6">
              <Button onClick={p.onCollect}>{amount != null ? `Collect my ${formatNaira(amount)}` : 'Collect it'}</Button>
            </div>
          </div>
        ) : (
          <div className={`mt-auto flex flex-col items-center gap-2 rounded-[20px] pt-6 text-center transition-opacity duration-200${phase === 'drop' ? ' opacity-0' : ''}`}
            style={{ background: 'linear-gradient(to top, var(--background) 55%, transparent)' }}>
            <p className="title text-[34px] leading-[38px]">{reduced ? 'Your share is waiting' : phase === 'air' ? 'Tap a note to catch it' : 'Catching…'}</p>
            <div className="pointer-events-auto w-full">
              <Button variant={reduced ? 'primary' : 'link'} className={reduced ? undefined : 'disabled:bg-transparent'} disabled={phase !== 'air'} onClick={() => void catchNote(null)}>Catch one for me</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
