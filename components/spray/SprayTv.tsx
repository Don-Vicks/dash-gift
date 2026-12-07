'use client';
// Party TV screen (/s/[pk]?tv=1#seed). Always dark (Owambe Night). Notes fall behind the QR, never over it.
// Polls GET /api/spray/<envelope> every 3 s: who caught what comes from the guests' claim memos on chain.
// On the sender's device (the spray is in My Sprays) unclaimed shares can be taken back: each share key signs its own reclaim.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { QrCode } from '@/components/QrCode';
import type { SprayStateResponse } from '@/lib/api-contract';
import { claimSubmit, getSpray, reclaimPlan } from '@/lib/client/api';
import { formatNaira } from '@/lib/client/format';
import { decodeFragment } from '@/lib/client/gift';
import { envelopeKeypair, findSpray, shareKeypair, sprayLink, type MySpray } from '@/lib/client/spray';
import { signWithKey } from '@/lib/client/tx';

const NOTES = [
  { left: '4%', dur: 6, delay: -1, spin: 18, rest: '12%' }, { left: '38%', dur: 11, delay: -6, spin: 12, rest: '70%' },
  { left: '60%', dur: 8, delay: -3, spin: 8, rest: '6%' }, { left: '86%', dur: 6, delay: -4.5, spin: 22, rest: '40%' },
  { left: '47%', dur: 11, delay: -1.5, spin: 26, rest: '30%' }, { left: '92%', dur: 8, delay: -7, spin: 12, rest: '84%' },
  { left: '20%', dur: 6, delay: -2.5, spin: 30, rest: '88%' }, { left: '72%', dur: 11, delay: -9, spin: 16, rest: '60%' },
];

export function SprayTv({ pk, message = 'Spray!', host = 'Your host', ngn, shares = 10 }: { pk: string; message?: string; host?: string; ngn?: number; shares?: number }) {
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [bad, setBad] = useState(false);
  const [state, setState] = useState<SprayStateResponse | null>(null);
  const [reclaim, setReclaim] = useState<null | 'busy' | string>(null);
  const [mine, setMine] = useState<MySpray | undefined>();
  const seen = useRef(false);

  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    const s = decodeFragment(window.location.hash);
    if (!s || envelopeKeypair(s).publicKey.toBase58() !== pk) { setBad(true); return; }
    setSeed(s);
    setMine(findSpray(pk));
  }, [pk]);

  useEffect(() => {
    let live = true;
    const tick = () => getSpray(pk, shares).then((r) => { if (live) setState(r); }).catch(() => undefined);
    void tick();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void tick(); }, 3000);
    return () => { live = false; clearInterval(t); };
  }, [pk, shares]);

  const rate = state?.ngnPerUsd ?? null;
  const toNgn = (raw: string) => (rate ? (Number(raw) / 1e6) * rate : null);
  const caught = (state?.shares ?? []).filter((s) => s.status === 'caught').sort((a, b) => (b.caughtAt ?? 0) - (a.caughtAt ?? 0));
  const funded = (state?.shares ?? []).filter((s) => s.status === 'funded');
  const totalNgn = state && state.found ? toNgn(state.totalRaw) : (ngn ?? null);
  const leftNgn = state && state.found ? toNgn(state.leftRaw) : null;
  const n = state?.found ? state.n : shares;
  const link = seed ? sprayLink(pk, seed, { host, message, ngn, shares: n }) : '';

  const takeBack = async () => {
    if (!seed || !mine) return;
    setReclaim('busy');
    let back = 0;
    try {
      for (const s of funded) {
        const plan = await reclaimPlan({ giftPubkey: s.pubkey, to: mine.sender });
        await claimSubmit({ signedTxBase64: signWithKey(plan.txBase64, shareKeypair(seed, s.index)) });
        back++;
      }
      setReclaim(`${back} share${back === 1 ? '' : 's'} came back to your wallet.`);
    } catch (e) {
      setReclaim(`${back} came back; then: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (bad) {
    return <main className="flex min-h-dvh items-center justify-center p-8 text-center"><p className="title">This party link is missing a piece. Open the whole link.</p></main>;
  }

  return (
    <main className="relative min-h-dvh overflow-hidden" style={{ background: 'radial-gradient(ellipse at 30% 40%, #5B2A86 0%, #150F1F 70%)' }}>
      <div className="notes" aria-hidden>
        {NOTES.map((x, i) => (
          <div key={i} className={`note-n${i % 3 === 1 ? ' paper' : ''}`}
            style={{ left: x.left, '--dur': `${x.dur}s`, '--delay': `${x.delay}s`, '--spin': `${x.spin}deg`, '--rest-top': x.rest } as CSSProperties}>₦1,000</div>
        ))}
      </div>
      <div className="relative z-[2] mx-auto grid min-h-dvh max-w-[1280px] grid-cols-1 items-center gap-10 p-8 lg:grid-cols-[minmax(320px,440px)_1fr] lg:gap-14 lg:p-14">
        <div className="flex flex-col items-center gap-4">
          <p className="font-display text-2xl font-extrabold">dash<span className="text-gold">.</span> <span className="text-primary">Spray</span></p>
          <div className="relative z-[3] rounded-[28px] bg-white p-5 shadow-[0_0_0_10px_var(--primary)]">
            {link ? <QrCode value={link} size={300} label="Scan to catch a share" dark="#150F1F" /> : <span className="block h-[300px] w-[300px]" />}
          </div>
          <p className="text-2xl font-semibold">Scan to catch a share</p>
        </div>
        <div>
          <h1 className="title-xl" style={{ fontSize: 'clamp(40px, 5vw, 64px)', lineHeight: 1.05 }}>{message}</h1>
          <p className="mt-3 text-xl text-muted-foreground lg:text-2xl">{host} is spraying {formatNaira(totalNgn)}</p>
          {state && !state.found ? <p className="mt-3 text-lg text-muted-foreground" aria-live="polite">Filling the envelope… (waiting for the network)</p> : null}
          <div className="mt-6 h-3.5 overflow-hidden rounded-full bg-card"><div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${n ? (caught.length / n) * 100 : 0}%` }} /></div>
          <p className="tabular mt-2 text-lg text-muted-foreground" aria-live="polite">{caught.length} of {n} caught · {formatNaira(leftNgn)} left</p>
          <ul className="mt-6 flex flex-col gap-2.5" aria-label="Who caught what">
            {caught.slice(0, 5).map((c, i) => (
              <li key={c.pubkey} className={`catch-in flex items-center justify-between rounded-[18px] border border-border bg-card px-5 py-3.5 text-xl lg:text-2xl ${i === 0 ? 'catch-flash' : ''}`}>
                <span className="flex items-center gap-3"><span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary font-bold">{(c.name || 'G')[0]}</span>{c.name || 'A guest'}</span>
                <span className="tabular font-bold text-gold">{formatNaira(toNgn(c.usdcRaw))}</span>
              </li>
            ))}
            {caught.length > 5 ? <li className="px-5 text-lg text-muted-foreground">+ {caught.length - 5} more</li> : null}
          </ul>
          {mine && state?.found && funded.length ? (
            <div className="mt-6">
              <button type="button" disabled={reclaim === 'busy'} onClick={() => void takeBack()} className="min-h-12 rounded-full border border-border px-5 text-base text-muted-foreground hover:bg-card">
                {reclaim === 'busy' ? 'Taking back…' : `Party over? Take back ${funded.length} unclaimed share${funded.length === 1 ? '' : 's'}`}
              </button>
              {reclaim && reclaim !== 'busy' ? <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">{reclaim}</p> : null}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
