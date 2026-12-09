'use client';
// The party is over: the gold "All caught!" card takes the QR's place, and the right column shows the stats and the
// credits ("Tonight's catchers"). Every name and figure comes from `stats` (live: claim memos and block times on chain;
// demo: pretend guests, and the footer says so). Reduced motion: the credits sit still in two columns.
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CgCredit } from '@/components/ui';
import { formatNaira } from '@/lib/client/format';
import { formatDuration, type FinaleStats } from '@/lib/client/party-stats';
import { CrownIcon } from './CrownIcon';

export interface FinaleProps {
  stats: FinaleStats;
  host: string;
  message: string;
  /** Live screen (real money on Solana), or the zero-funds demo. */
  live: boolean;
  /** "Spray again" (live, on the host's device only) or "Make a real Spray" (demo). Always a plain page, never the party link. */
  againHref?: string;
}

// The same footprint as the QR card: the QR's size plus the card's 20 px padding on each side.
const CARD: CSSProperties = { width: 'calc(clamp(240px, min(46vh, 34vw), 560px) + 40px)', aspectRatio: '1 / 1', containerType: 'inline-size' };
const DEFAULT_HOST = 'Your host';

function hostName(host: string): string | null {
  const h = host.trim();
  return h && h !== DEFAULT_HOST ? h : null;
}

/** The catchers roll up from the bottom of their window over 12 s, then hold on the last rows. */
function Credits({ credits }: { credits: FinaleStats['credits'] }) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [roll, setRoll] = useState<CSSProperties | null>(null);
  // More catchers than the window holds: the row cut at the top edge fades instead of being sliced.
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const b = box.current, l = list.current;
    if (!b || !l) return;
    const end = Math.min(0, b.clientHeight - l.scrollHeight);
    setRoll({ '--from': `${b.clientHeight}px`, '--end': `${end}px` } as CSSProperties);
    setLong(end < 0);
  }, [credits.length]);
  return (
    <div ref={box} className={`credits-box mt-2 overflow-hidden${long ? ' credits-fade' : ''}`} style={{ maxHeight: 'clamp(11rem, calc(48vh - 160px), 32vh)' }}>
      <ol ref={list} className={`credits ${roll ? 'credits-roll' : ''}`} style={roll ?? undefined}>
        {credits.map((c, i) => (
          <li key={i} className="flex items-baseline justify-between gap-4 border-b border-white/10 py-1" style={{ fontSize: 'clamp(16px, 2.3vh, 26px)' }}>
            <span className="min-w-0 truncate">{c.name}</span>
            <span className="tabular flex-none font-bold text-gold">{formatNaira(c.ngn)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Two grid cells: the gold card (left, where the QR was) and the stats and credits (right). */
export function Finale({ stats, host, message, live, againHref }: FinaleProps) {
  const who = hostName(host);
  const over = stats.reclaimed > 0;
  const cards: Array<{ label: string; value: string; crown?: boolean }> = [];
  if (stats.biggest) cards.push({ label: 'Biggest catch', value: `${stats.biggest.name} · ${formatNaira(stats.biggest.ngn)}`, crown: true });
  if (stats.first) cards.push({ label: 'First to catch', value: stats.first.name });
  if (stats.durationS != null) cards.push({ label: 'All caught in', value: formatDuration(stats.durationS) });
  return (
    <>
      <div className="flex flex-col items-center gap-4">
        <a href="/" className="font-display text-2xl font-extrabold" aria-label="Dash home">dash<span className="text-gold">.</span> <span className="text-primary">Spray</span></a>
        <div role="status" className="relative z-[3] flex max-w-full flex-col items-center justify-center rounded-[28px] bg-gold p-6 text-center text-[#150F1F] shadow-[0_0_0_10px_var(--primary)]" style={CARD}>
          <p className="font-display font-extrabold leading-[0.95]" style={{ fontSize: 'clamp(40px, 15cqi, 110px)' }}>{over ? 'Party over!' : 'All caught!'}</p>
          {stats.caughtNgn != null ? (
            <p className="tabular mt-[5cqi] font-display font-extrabold leading-tight" style={{ fontSize: 'clamp(22px, 8cqi, 56px)' }}>{formatNaira(stats.caughtNgn)} sprayed.</p>
          ) : null}
          <p className="mt-[2cqi] font-display font-bold leading-tight" style={{ fontSize: 'clamp(18px, 6cqi, 40px)' }}>{who ? `Thank you from ${who}!` : 'Thank you!'}</p>
          {over ? (
            <p className="mt-[3cqi] font-semibold" style={{ fontSize: 'clamp(15px, 4.4cqi, 28px)' }}>
              {stats.caught} caught · {stats.reclaimed} came back to {who ?? 'the host'}
            </p>
          ) : null}
        </div>
      </div>
      <div className="relative z-[3] rounded-[20px] bg-[#150F1F]/80 p-4 lg:bg-transparent lg:p-0">
        <h1 className="title-xl" style={{ fontSize: 'clamp(32px, min(5vw, 6.5vh), 64px)', lineHeight: 1.05 }}>{message}</h1>
        {cards.length ? (
          <dl className="mt-4 flex flex-col gap-2">
            {cards.map((c) => (
              <div key={c.label} className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-[18px] border border-border bg-card px-5 py-2" style={{ fontSize: 'clamp(16px, 2.5vh, 28px)' }}>
                <dt className="inline-flex items-center gap-2 text-muted-foreground">{c.crown ? <CrownIcon className="flex-none text-gold" /> : null}{c.label}</dt>
                <dd className="tabular font-display font-bold text-white">{c.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {stats.credits.length ? (
          <>
            <h2 className="mt-4 font-display font-bold text-gold" style={{ fontSize: 'clamp(18px, 2.6vh, 30px)' }}>Tonight&apos;s catchers</h2>
            <Credits credits={stats.credits} />
          </>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <p className="text-base text-muted-foreground lg:text-lg">{live ? 'Every catch was paid on Solana. Naira at today’s rate.' : 'Pretend guests · no money moves.'}</p>
          {againHref ? (
            <a href={againHref} className="inline-flex min-h-12 items-center rounded-full bg-primary px-6 text-base font-bold text-primary-foreground">{live ? 'Spray again' : 'Make a real Spray'}</a>
          ) : null}
        </div>
        <p className="mt-3 text-sm text-muted-foreground"><CgCredit /></p>
      </div>
    </>
  );
}
