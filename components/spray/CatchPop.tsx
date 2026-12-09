'use client';
// The catch takeover on the party screen: a new catch fills the right column (never the QR column) for 2.4 s with the
// guest's name, the amount rolling up and a burst of notes, then the list shows them at the top.
// Catches already on the board when the screen loads never pop. Two or three in one poll play one after another,
// oldest first; more than that fold into a closing "+N more caught!" card. Names and amounts come only from `caught`.
import { useEffect, useReducer, useRef, useState, type CSSProperties } from 'react';
import { formatNaira } from '@/lib/client/format';
import { crown, ding } from '@/lib/client/party-sound';
import { addPops, emptyPops, newCatches, newCrownKey, nextPop, type Pops } from '@/lib/client/party-stats';
import { CrownIcon } from './CrownIcon';
import type { Catch } from './PartyScreen';

const POP_MS = 2_400;
const MORE_MS = 1_500;
const COUNT_MS = 700;

// 14 notes thrown out from the centre in a ring, a little uneven so it reads as a throw, not a clock face.
const BURST = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2 + (i % 2 ? 0.18 : -0.12);
  const r = 240 + ((i * 53) % 5) * 40;
  return { dx: `${Math.round(Math.cos(a) * r)}px`, dy: `${Math.round(Math.sin(a) * r * 0.7)}px`, rot: `${((i * 67) % 120) - 60}deg`, gold: i % 2 === 1 };
});

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** ₦0 up to the real amount in 700 ms (straight to it with reduced motion). */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return; }
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / COUNT_MS);
      setShown(value * (1 - (1 - p) ** 3));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{formatNaira(shown)}</>;
}

/**
 * The name is as big as the column allows, up to 180 px, and long names shrink to stay on one line where they can
 * (names run up to 16 letters, 24 in the demo). The overlay is a size container, so 1cqi is 1% of its width; a
 * Bricolage letter is a little under 0.6 em wide.
 */
function nameSize(name: string): string {
  return `clamp(36px, ${(155 / Math.max(4, name.length)).toFixed(2)}cqi, 180px)`;
}

type Act = { t: 'add'; items: Catch[] } | { t: 'next' } | { t: 'clear' };
function reduce(s: Pops<Catch>, a: Act): Pops<Catch> {
  if (a.t === 'add') return addPops(s, a.items);
  if (a.t === 'next') return nextPop(s);
  return emptyPops();
}

/**
 * `replay`: the board can start over (the zero-funds demo), so guests who left it pop again when they come back.
 * `crownKey`: who holds the crown (Lucky split). A new catch that takes it from someone else says "NEW CROWN!".
 */
export function CatchPop({ caught, ready, replay = false, crownKey }: { caught: Catch[]; ready: boolean; replay?: boolean; crownKey?: string }) {
  const [pops, dispatch] = useReducer(reduce, undefined, emptyPops<Catch>);
  const seen = useRef(new Set<string>());
  const seeded = useRef(false);
  const latest = useRef(caught);
  latest.current = caught;
  const sig = caught.map((c) => c.key).join('|');
  // The crown before this batch of catches, and the catches that took it from someone (they get "NEW CROWN!").
  const prevCrown = useRef<string | undefined>(undefined);
  const crowned = useRef(new Set<string>());

  // Seed once with what is already on the board (no pop), then queue each catch that is new since.
  useEffect(() => {
    if (!ready) { dispatch({ t: 'clear' }); prevCrown.current = undefined; return; }
    const list = latest.current;
    if (!seeded.current) {
      seeded.current = true;
      seen.current = new Set(list.map((c) => c.key));
      prevCrown.current = crownKey; // a screen opened mid-party takes the crown as it is, quietly
      return;
    }
    const fresh = newCatches(seen.current, list, { forget: replay });
    const taker = newCrownKey(prevCrown.current, crownKey, fresh);
    prevCrown.current = crownKey; // also when the demo starts over: the crown going back is not a catch
    for (const c of fresh) crowned.current.delete(c.key);
    if (taker) crowned.current.add(taker);
    if (fresh.length) dispatch({ t: 'add', items: fresh });
  }, [ready, sig, replay, crownKey]);

  // One timer per pop on screen; the ka-ching (or the crown's drum roll) plays as it starts, only if the host turned sound on.
  const cur = pops.cur;
  const isCrown = cur?.kind === 'catch' && crowned.current.has(cur.c.key);
  useEffect(() => {
    if (!cur) return;
    if (cur.kind === 'catch') (crowned.current.has(cur.c.key) ? crown : ding)();
    const t = setTimeout(() => dispatch({ t: 'next' }), cur.kind === 'more' ? MORE_MS : POP_MS);
    return () => clearTimeout(t);
  }, [cur]);

  const name = cur?.kind === 'catch' ? cur.c.name || 'A guest' : '';
  const ngn = cur?.kind === 'catch' ? cur.c.ngn : null;
  const said = !cur ? '' : cur.kind === 'more' ? `${cur.n} more caught` : ngn != null ? `${name} caught ${formatNaira(ngn)}${isCrown ? ' and takes the crown' : ''}` : `${name} caught a share`;

  return (
    <>
      <p className="sr-only" aria-live="assertive">{said}</p>
      {cur ? (
        <div
          key={cur.kind === 'catch' ? cur.c.key : `more-${cur.n}`}
          aria-hidden
          className="pop-out absolute inset-0 z-[4] flex min-h-[320px] flex-col items-center justify-center overflow-hidden rounded-[20px] bg-[#150F1F]/[0.96] px-6 text-center backdrop-blur-sm"
          style={{ containerType: 'inline-size', '--pop-ms': `${cur.kind === 'more' ? MORE_MS : POP_MS}ms` } as CSSProperties}
        >
          {cur.kind === 'catch' ? (
            <>
              <div className="note-burst">
                {BURST.map((b, i) => (
                  <i key={i} className={b.gold ? 'gold' : undefined} style={{ '--dx': b.dx, '--dy': b.dy, '--rot': b.rot } as CSSProperties}>₦</i>
                ))}
              </div>
              <p className="pop-name relative inline-flex items-center gap-2 font-display text-2xl font-bold uppercase tracking-[0.12em] text-gold lg:text-3xl">{isCrown ? <><CrownIcon />New crown!</> : 'Caught it!'}</p>
              <p className="pop-name relative mt-2 line-clamp-2 max-w-full break-words font-display font-extrabold leading-[0.95] text-white" style={{ fontSize: nameSize(name) }}>{name}</p>
              {ngn != null ? (
                <p className="pop-name tabular relative mt-4 font-display font-extrabold text-gold" style={{ fontSize: 'clamp(40px, 6vw, 96px)' }}>+<CountUp value={ngn} /></p>
              ) : null}
            </>
          ) : (
            <p className="pop-name relative font-display font-extrabold text-gold" style={{ fontSize: 'clamp(48px, 7vw, 120px)' }}>+{cur.n} more caught!</p>
          )}
        </div>
      ) : null}
    </>
  );
}
