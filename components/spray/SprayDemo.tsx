'use client';
// Zero-funds Spray demo (/spray?demo=1): the party screen with simulated guests catching shares.
// Client only: no wallet, no network calls, no transactions. The QR opens the demo gift.
import { useEffect, useState } from 'react';
import { PartyScreen, type Catch } from './PartyScreen';

const TOTAL = 50_000;
// A "Lucky" split of ₦50,000 into 10 shares, every share ≥ ₦1,000.
const SHARES: Array<[string, number]> = [
  ['Ada', 7_400], ['Tunde', 3_100], ['Chioma', 9_800], ['Emeka', 1_600], ['Bisi', 5_200],
  ['Kemi', 2_300], ['Ifeanyi', 6_900], ['Funke', 1_200], ['Segun', 4_700], ['Ngozi', 7_800],
];
const STEP_MS = 2_200;
const REST_MS = 5_000;

export function SprayDemo() {
  const [count, setCount] = useState(0);
  const [qr, setQr] = useState('');
  useEffect(() => { setQr(`${window.location.origin}/demo`); }, []);

  useEffect(() => {
    const t = setTimeout(() => setCount((c) => (c >= SHARES.length ? 0 : c + 1)), count >= SHARES.length ? REST_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [count]);

  const caught: Catch[] = SHARES.slice(0, count).map(([name, ngn]) => ({ key: name, name, ngn })).reverse();
  const left = TOTAL - SHARES.slice(0, count).reduce((a, [, n]) => a + n, 0);

  return (
    <PartyScreen
      qr={qr} qrLabel="Scan to try a demo gift" message="Happy 40th, Tolu!" host="Victor" totalNgn={TOTAL} leftNgn={left} n={SHARES.length} caught={caught}
      banner={
        <div className="relative z-[4] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-gold px-4 py-2.5 text-center text-sm font-semibold text-accent-foreground" role="note">
          <span>Demo party screen: the guests are pretend and no money moves.</span>
          <a href="/spray" className="underline underline-offset-[3px]">Make a real Spray</a>
          <a href="/" className="underline underline-offset-[3px]">Dash home</a>
        </div>
      }
    />
  );
}
