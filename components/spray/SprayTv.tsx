'use client';
// Party TV screen (/s/[pk]?tv=1#seed). Always dark (Owambe Night). The seed is taken out of the address bar once read.
// Polls GET /api/spray/<envelope> every 3 s: who caught what comes from the guests' claim memos on chain.
// On the sender's device (the spray is in My Sprays) unclaimed shares can be taken back: each share key signs its own reclaim.
// Only shares whose key this link's seed derives are shown, counted or taken back: a stranger's tx can't add any.
import bs58 from 'bs58';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SprayStateResponse } from '@/lib/api-contract';
import { claimSubmit, getSpray, reclaimPlan } from '@/lib/client/api';
import { decodeFragment } from '@/lib/client/gift';
import { finaleStats, isEqualSplitRaw, partyGame, partyOver } from '@/lib/client/party-stats';
import { envelopeKeypair, findSpray, recallSeed, rememberSeed, seedShares, shareKeypair, sharePubkeys, sprayLink, SPRAY_MAX_SHARES, type MySpray } from '@/lib/client/spray';
import { signWithKey } from '@/lib/client/tx';
import { friendlySendError } from '@/components/send/funds';
import type { FinaleProps } from './Finale';
import { HallControls } from './HallControls';
import { PartyScreen } from './PartyScreen';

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
    // The seed leaves the address bar once read (as on the guest page); it stays in memory and in this tab's
    // sessionStorage, so a reload of the party screen still works. The QR below carries the guest link.
    const mySpray = findSpray(pk);
    const s = decodeFragment(window.location.hash) ?? recallSeed(pk) ?? (mySpray ? bs58.decode(mySpray.seed) : null);
    if (window.location.hash) history.replaceState(history.state, '', window.location.pathname + window.location.search);
    if (!s || envelopeKeypair(s).publicKey.toBase58() !== pk) { setBad(true); return; }
    rememberSeed(pk, s);
    setSeed(s);
    setMine(mySpray);
  }, [pk]);

  useEffect(() => {
    let live = true;
    const tick = () => getSpray(pk, shares).then((r) => { if (live) setState(r); }).catch(() => undefined);
    void tick();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void tick(); }, 3000);
    return () => { live = false; clearInterval(t); };
  }, [pk, shares]);

  const keys = useMemo(() => (seed ? sharePubkeys(seed, SPRAY_MAX_SHARES) : null), [seed]);
  // No seed (it is still being read): the server's list as it is. With the seed: only the shares it derives.
  const own = useMemo(() => (keys ? seedShares(keys, state?.shares ?? []) : (state?.shares ?? [])), [keys, state]);
  const rate = state?.ngnPerUsd ?? null;
  const toNgn = (raw: string | bigint) => (rate ? (Number(raw) / 1e6) * rate : null);
  const sum = (list: typeof own) => list.reduce((t, s) => t + BigInt(s.usdcRaw), 0n);
  const caught = own.filter((s) => s.status === 'caught').sort((a, b) => (b.caughtAt ?? 0) - (a.caughtAt ?? 0));
  const funded = own.filter((s) => s.status === 'funded');
  const totalNgn = state && state.found ? toNgn(sum(own)) : (ngn ?? null);
  const leftNgn = state && state.found ? toNgn(sum(funded)) : null;
  // Take-back only on the device that funded this Spray, and only if the chain agrees which wallet that was.
  const canTakeBack = !!mine && !!state?.found && funded.length > 0 && (!state.sender || state.sender === mine.sender);
  const n = state?.found ? state.n : shares;
  const caughtList = caught.map((c) => ({ key: c.pubkey, name: c.name ?? '', ngn: toNgn(c.usdcRaw) }));
  // The crown and the tease need naira figures: left out until the envelope is found and the rate is in.
  // Equal or Lucky is read from raw USDC, so rate drift never flips it. If the funding went out in 2 txs and only one
  // has landed, the list is partial for a moment: the tease then speaks for the shares seen so far.
  const raws = own.map((s) => BigInt(s.usdcRaw));
  const equal = isEqualSplitRaw(raws);
  const party = state?.found && rate && own.length
    ? partyGame(caughtList, own.map((s) => ({ ngn: toNgn(s.usdcRaw), status: s.status })), equal,
      equal ? (toNgn(raws.reduce((a, b) => (b > a ? b : a))) ?? undefined) : undefined)
    : undefined;
  const link = seed ? sprayLink(pk, seed, { host, message, ngn, shares: n }) : '';
  // The finale: every share caught or taken back (none waiting, none drained but not read yet). Once it shows it stays,
  // so a poll that briefly comes back short never takes it away or plays the rain and the fanfare again.
  const [finale, setFinale] = useState<FinaleProps | undefined>();
  useEffect(() => {
    if (!state?.found || !partyOver(true, state.n, own)) return;
    const r = state.ngnPerUsd ?? null;
    setFinale({
      stats: finaleStats(own.map((s) => ({ name: s.name ?? '', ngn: r ? (Number(s.usdcRaw) / 1e6) * r : null, status: s.status, caughtAt: s.caughtAt, index: s.index }))),
      host, message, live: true, againHref: mine ? '/spray' : undefined,
    });
  }, [state, own, host, message, mine]);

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
      setReclaim(`${back} came back. ${friendlySendError(e, { signed: true })}`);
    }
  };

  if (bad) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
        <p className="title">This party link is missing a piece</p>
        <p className="max-w-md text-lg text-muted-foreground">Open the whole party link again, on the phone or laptop that made the Spray.</p>
        <a href="/" className="mt-2 inline-flex min-h-12 items-center rounded-full border border-border px-5 text-base">Go to Dash</a>
      </main>
    );
  }

  return (
    <PartyScreen
      qr={link} qrLabel="Scan to catch a share" message={message} host={host} totalNgn={totalNgn} leftNgn={leftNgn} n={n}
      caught={caughtList} party={party} finale={finale}
      filling={!!state && !state.found}
      loaded={!!state}
      controls={<HallControls />}
      footer={canTakeBack && !finale ? (
        <div className="mt-6">
          <button type="button" disabled={reclaim === 'busy'} onClick={() => void takeBack()} className="min-h-12 rounded-full border border-border px-5 text-base text-muted-foreground hover:bg-card">
            {reclaim === 'busy' ? 'Taking back…' : `Party over? Take back ${funded.length} unclaimed share${funded.length === 1 ? '' : 's'}`}
          </button>
          {reclaim && reclaim !== 'busy' ? <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">{reclaim}</p> : null}
        </div>
      ) : null}
    />
  );
}
