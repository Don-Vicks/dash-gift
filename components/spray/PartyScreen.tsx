'use client';
// The party TV view (Owambe Night), shared by the live screen (SprayTv) and the zero-funds demo (SprayDemo).
// Notes fall behind the QR, never over it.
import type { CSSProperties, ReactNode } from 'react';
import { QrCode } from '@/components/QrCode';
import { CgCredit } from '@/components/ui';
import { formatNaira } from '@/lib/client/format';

const NOTES = [
  { left: '4%', dur: 6, delay: -1, spin: 18, rest: '12%' }, { left: '38%', dur: 11, delay: -6, spin: 12, rest: '70%' },
  { left: '60%', dur: 8, delay: -3, spin: 8, rest: '6%' }, { left: '86%', dur: 6, delay: -4.5, spin: 22, rest: '40%' },
  { left: '47%', dur: 11, delay: -1.5, spin: 26, rest: '30%' }, { left: '92%', dur: 8, delay: -7, spin: 12, rest: '84%' },
  { left: '20%', dur: 6, delay: -2.5, spin: 30, rest: '88%' }, { left: '72%', dur: 11, delay: -9, spin: 16, rest: '60%' },
];

export interface Catch { key: string; name: string; ngn: number | null }

export function PartyScreen(p: {
  qr: string; qrLabel: string; message: string; host: string; totalNgn: number | null; leftNgn: number | null;
  n: number; caught: Catch[]; filling?: boolean; banner?: ReactNode; footer?: ReactNode;
}) {
  const { caught, n } = p;
  return (
    <main className="relative min-h-dvh overflow-hidden" style={{ background: 'radial-gradient(ellipse at 30% 40%, #5B2A86 0%, #150F1F 70%)' }}>
      <div className="notes" aria-hidden>
        {NOTES.map((x, i) => (
          <div key={i} className={`note-n${i % 3 === 1 ? ' paper' : ''}${i >= 4 ? ' max-lg:hidden' : ''}`}
            style={{ left: x.left, '--dur': `${x.dur}s`, '--delay': `${x.delay}s`, '--spin': `${x.spin}deg`, '--rest-top': x.rest } as CSSProperties}>₦1,000</div>
        ))}
      </div>
      {p.banner}
      <div className="relative z-[2] mx-auto grid min-h-dvh max-w-[1280px] grid-cols-1 items-center gap-10 p-8 lg:grid-cols-[minmax(320px,440px)_1fr] lg:gap-14 lg:p-14">
        <div className="flex flex-col items-center gap-4">
          <a href="/" className="font-display text-2xl font-extrabold" aria-label="Dash home">dash<span className="text-gold">.</span> <span className="text-primary">Spray</span></a>
          <div className="relative z-[3] rounded-[28px] bg-white p-5 shadow-[0_0_0_10px_var(--primary)]">
            {p.qr ? <QrCode value={p.qr} size={300} label={p.qrLabel} dark="#150F1F" /> : <span className="block h-[300px] w-[300px]" />}
          </div>
          <p className="relative z-[3] rounded-full bg-[#150F1F]/80 px-4 py-1 text-center text-2xl font-semibold">{p.qrLabel}</p>
        </div>
        <div className="relative z-[3] rounded-[20px] bg-[#150F1F]/80 p-4 lg:bg-transparent lg:p-0">
          <h1 className="title-xl" style={{ fontSize: 'clamp(40px, 5vw, 64px)', lineHeight: 1.05 }}>{p.message}</h1>
          <p className="mt-3 text-xl text-muted-foreground lg:text-2xl">{p.host} is spraying {formatNaira(p.totalNgn)}</p>
          {p.filling ? <p className="mt-3 text-lg text-muted-foreground" aria-live="polite">Filling the envelope… (waiting for the network)</p> : null}
          <div className="mt-6 h-3.5 overflow-hidden rounded-full bg-card"><div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${n ? (caught.length / n) * 100 : 0}%` }} /></div>
          <p className="tabular mt-2 text-lg text-muted-foreground" aria-live="polite">{caught.length} of {n} caught · {formatNaira(p.leftNgn)} left</p>
          <ul className="mt-6 flex flex-col gap-2.5" aria-label="Who caught what">
            {caught.slice(0, 5).map((c, i) => (
              <li key={c.key} className={`catch-in flex items-center justify-between rounded-[18px] border border-border bg-card px-5 py-3.5 text-xl lg:text-2xl ${i === 0 ? 'catch-flash' : ''}`}>
                <span className="flex items-center gap-3"><span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary font-bold">{(c.name || 'G')[0]}</span>{c.name || 'A guest'}</span>
                <span className="tabular font-bold text-gold">{formatNaira(c.ngn)}</span>
              </li>
            ))}
            {caught.length > 5 ? <li className="px-5 text-lg text-muted-foreground">+ {caught.length - 5} more</li> : null}
          </ul>
          {p.footer}
          <p className="mt-6 text-base text-muted-foreground"><CgCredit /></p>
        </div>
      </div>
    </main>
  );
}
