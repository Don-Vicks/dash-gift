'use client';
// The party TV view (Owambe Night), shared by the live screen (SprayTv) and the zero-funds demo (SprayDemo).
// Notes fall behind the QR, never over it.
// Hall mode: the QR and the caught count are sized to read and scan from about 5 m off a TV.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { QrCode } from '@/components/QrCode';
import { CgCredit } from '@/components/ui';
import { formatNaira } from '@/lib/client/format';
import { fanfare } from '@/lib/client/party-sound';
import { teaseLine, type PartyGame } from '@/lib/client/party-stats';
import { CatchPop } from './CatchPop';
import { CrownIcon } from './CrownIcon';
import { Finale, type FinaleProps } from './Finale';

const QR_SIZE: CSSProperties = { width: 'clamp(240px, min(46vh, 34vw), 560px)', height: 'auto' };
const ROW_TEXT = 'text-xl lg:text-[length:clamp(22px,4vh,44px)]';
// With the crown badge and the tease line, a laptop or 720p TV (under 1000 px tall) has room for 2 rows, not 3.
const SHORT_LG = 'lg:[@media(max-height:999px)]:hidden';

const NOTES = [
  { left: '4%', dur: 6, delay: -1, spin: 18, rest: '12%' }, { left: '38%', dur: 11, delay: -6, spin: 12, rest: '70%' },
  { left: '60%', dur: 8, delay: -3, spin: 8, rest: '6%' }, { left: '86%', dur: 6, delay: -4.5, spin: 22, rest: '40%' },
  { left: '47%', dur: 11, delay: -1.5, spin: 26, rest: '30%' }, { left: '92%', dur: 8, delay: -7, spin: 12, rest: '84%' },
  { left: '20%', dur: 6, delay: -2.5, spin: 30, rest: '88%' }, { left: '72%', dur: 11, delay: -9, spin: 16, rest: '60%' },
];

// The finale rain: 16 notes fall once, fast, then leave the screen (the 8 slow notes carry on). One note per 6% slot
// across the screen; the delays are shuffled so the shower never lines up into a diagonal.
const RAIN_DELAY = [0.3, 0.85, 0.1, 0.6, 0.95, 0.2, 0.7, 0, 0.45, 0.8, 0.15, 0.55, 0.05, 0.9, 0.35, 0.65];
const RAIN = RAIN_DELAY.map((delay, j) => ({ left: `${3 + j * 6}%`, delay, dur: 2 + ((j * 5) % 3) * 0.2, spin: 10 + ((j * 11) % 24) }));
const RAIN_MS = 3_400; // the longest delay (0.95 s) plus the slowest fall (2.4 s)

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export interface Catch { key: string; name: string; ngn: number | null }

export function PartyScreen(p: {
  qr: string; qrLabel: string; message: string; host: string; totalNgn: number | null; leftNgn: number | null;
  n: number; caught: Catch[]; filling?: boolean; banner?: ReactNode; footer?: ReactNode;
  /** Hall controls (full screen, sound): fixed top-left on big screens (below the demo banner, clear of the QR label on short laptop screens), at the end of the page on phones. */
  controls?: ReactNode;
  /** False until the first real data is in, so the catches already on the board never pop or make a sound. */
  loaded?: boolean;
  /** The board starts over (the zero-funds demo): guests who left it pop again on the next round. */
  replay?: boolean;
  /** The Lucky split game: who holds the crown, and the "big one is still in the envelope" line. Left out when there is no naira rate. */
  party?: PartyGame;
  /** The party is over: the gold "All caught!" card and the credits take the place of the QR and the list. */
  finale?: FinaleProps;
}) {
  const { caught, n, party } = p;
  const loaded = p.loaded ?? true;
  const crown = party && !party.equal ? party.crown : null;
  const tease = party ? teaseLine(party, formatNaira) : null;
  // On the way into the finale: one fast shower of notes (not with reduced motion) and the fanfare (only if sound is on).
  const ending = !!p.finale;
  const [rain, setRain] = useState(false);
  useEffect(() => {
    if (!ending) { setRain(false); return; }
    fanfare();
    if (reducedMotion()) return;
    setRain(true);
    const t = setTimeout(() => setRain(false), RAIN_MS);
    return () => clearTimeout(t);
  }, [ending]);
  return (
    <main className="relative min-h-dvh overflow-hidden" style={{ background: 'radial-gradient(ellipse at 30% 40%, #5B2A86 0%, #150F1F 70%)' }}>
      <div className="notes" aria-hidden>
        {NOTES.map((x, i) => (
          <div key={i} className={`note-n${i % 3 === 1 ? ' paper' : ''}${i >= 4 ? ' max-lg:hidden' : ''}`}
            style={{ left: x.left, '--dur': `${x.dur}s`, '--delay': `${x.delay}s`, '--spin': `${x.spin}deg`, '--rest-top': x.rest } as CSSProperties}>₦1,000</div>
        ))}
        {rain ? RAIN.map((x, i) => (
          <div key={`r${i}`} className={`note-n rain-n${i % 2 ? ' paper' : ''}`}
            style={{ left: x.left, '--dur': `${x.dur}s`, '--delay': `${x.delay}s`, '--spin': `${x.spin}deg` } as CSSProperties}>₦1,000</div>
        )) : null}
      </div>
      {p.banner}
      <div className="relative z-[2] mx-auto grid min-h-dvh max-w-[1280px] grid-cols-1 items-center gap-10 p-8 lg:grid-cols-[minmax(320px,620px)_1fr] lg:gap-14 lg:p-14 2xl:max-w-[1600px]">
        {p.finale ? <Finale {...p.finale} /> : <>
          <div className="flex flex-col items-center gap-4">
            <a href="/" className="font-display text-2xl font-extrabold" aria-label="Dash home">dash<span className="text-gold">.</span> <span className="text-primary">Spray</span></a>
            <p className="relative z-[3] text-center font-display font-bold text-gold" style={{ fontSize: 'clamp(22px, 3vh, 36px)' }}>Point your phone camera here</p>
            <div className="relative z-[3] rounded-[28px] bg-white p-5 shadow-[0_0_0_10px_var(--primary)]">
              {p.qr ? <QrCode value={p.qr} size={560} ecl="L" label={p.qrLabel} dark="#150F1F" style={QR_SIZE} /> : <span className="block" style={{ ...QR_SIZE, aspectRatio: '1 / 1' }} />}
            </div>
            <p className="relative z-[3] rounded-full bg-[#150F1F]/80 px-4 py-1 text-center text-2xl font-semibold">{p.qrLabel}</p>
          </div>
          <div className="relative z-[3] rounded-[20px] bg-[#150F1F]/80 p-4 lg:bg-transparent lg:p-0">
            <h1 className="title-xl" style={{ fontSize: 'clamp(40px, 5vw, 64px)', lineHeight: 1.05 }}>{p.message}</h1>
            <p className="mt-3 text-xl text-muted-foreground lg:text-2xl">{p.host} is spraying {formatNaira(p.totalNgn)}</p>
            {p.filling ? <p className="mt-3 text-lg text-muted-foreground" aria-live="polite">Filling the envelope… (waiting for the network)</p> : null}
            <div className="mt-6 h-3.5 overflow-hidden rounded-full bg-card"><div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${n ? (caught.length / n) * 100 : 0}%` }} /></div>
            <div aria-hidden className="tabular mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1 font-display font-extrabold leading-none">
              <p>
                <span className="text-gold" style={{ fontSize: 'clamp(48px, 9vh, 120px)' }}>{caught.length}</span>
                <span className="text-white/70" style={{ fontSize: 'clamp(28px, 5vh, 60px)' }}> / {n}</span>
                <span className="ml-3 text-2xl font-semibold text-muted-foreground lg:text-3xl">caught</span>
              </p>
              {p.leftNgn != null ? <p className="text-white" style={{ fontSize: 'clamp(26px, 5vh, 54px)' }}>{formatNaira(p.leftNgn)} left</p> : null}
            </div>
            <p className="sr-only" aria-live="polite">{caught.length} of {n} caught{p.leftNgn != null ? `, ${formatNaira(p.leftNgn)} left` : ''}</p>
            {crown || tease ? (
              <div className="mt-3 flex flex-col items-start gap-2">
                {crown ? (
                  <p className="inline-flex max-w-full items-center gap-2 rounded-[18px] bg-gold px-4 py-1.5 font-display text-base font-bold leading-snug text-[#150F1F] lg:text-[length:clamp(18px,2.4vh,26px)]">
                    <CrownIcon className="flex-none" />
                    <span className="min-w-0 break-words">{crown.name || 'A guest'} holds the crown · <span className="tabular whitespace-nowrap">{formatNaira(crown.ngn)}</span></span>
                  </p>
                ) : null}
                {tease ? <p className="tease-pulse font-display font-bold text-gold" style={{ fontSize: 'clamp(22px, 3vh, 32px)', lineHeight: 1.15 }}>{tease}</p> : null}
              </div>
            ) : null}
            <ul className={`${crown || tease ? 'mt-3' : 'mt-6'} flex flex-col gap-2.5`} aria-label="Who caught what">
              {caught.slice(0, 5).map((c, i) => (
                <li key={c.key} className={`catch-in flex items-center justify-between rounded-[18px] border border-border bg-card px-5 py-3.5 ${ROW_TEXT} ${i === 0 ? 'catch-flash' : ''} ${i >= 3 ? 'lg:hidden' : ''} ${i === 2 && (crown || tease) ? SHORT_LG : ''}`}>
                  <span className="flex items-center gap-3"><span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-secondary font-bold lg:h-[1.4em] lg:w-[1.4em]">{(c.name || 'G')[0]}</span>{crown?.key === c.key ? <><CrownIcon className="flex-none text-gold" /><span className="sr-only">Crown: </span></> : null}{c.name || 'A guest'}</span>
                  <span className="tabular font-bold text-gold">{formatNaira(c.ngn)}</span>
                </li>
              ))}
              {caught.length > 5 ? <li className="px-5 text-lg text-muted-foreground lg:hidden">+ {caught.length - 5} more</li> : null}
              {caught.length > 3 ? <li className={`hidden px-5 text-2xl text-muted-foreground lg:block ${crown || tease ? SHORT_LG : ''}`}>+ {caught.length - 3} more</li> : null}
            </ul>
            {p.footer}
            <p className="mt-6 text-base text-muted-foreground"><CgCredit /></p>
            {/* A new catch takes over this column only, so the QR stays clear to scan. */}
            <CatchPop caught={caught} ready={loaded} replay={p.replay} crownKey={crown?.key} />
          </div>
        </>}
      </div>
      {p.controls ? <div className="relative z-[5] flex justify-center px-8 pb-8 lg:fixed lg:left-5 lg:top-16 lg:block lg:p-0">{p.controls}</div> : null}
    </main>
  );
}
