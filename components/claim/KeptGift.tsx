'use client';
// "Your gift since you got it": opened from her saved link (/k/<pk>#<seed>), days later.
// Live value: GET /api/holding/<pk> (what the link holds on chain, priced in naira by CoinGecko).
// Send it on: a new link key gets everything (POST /api/holding/send mode "link"); Cash out: swap to USDC into an
// exchange's USDC deposit address, or the Solana address Paj gives for her bank account (naira payout) (mode "exchange": one tx per coin, each with a Lighthouse floor at CoinGecko's price,
// then a last tx with the USDC and the leftover SOL). The kept key signs here, one tx after another.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import { BackButton, BottomActions, Button, Caption, CgCredit, Field, LinkButton, Note, Screen, Skeleton, Wordmark, cx, inputCls } from '@/components/ui';
import { Sparkline } from '@/components/Sparkline';
import { decodeFragment, forgetLinkSeed, keypairFromSeed, newSeed, recallLinkSeed, rememberLinkSeed, whatsappShareUrl } from '@/lib/client/gift';
import { formatDateWAT, formatNaira, formatPct, nairaAria, priceNgnAt, quoteParts } from '@/lib/client/format';
import { keptLink } from '@/lib/client/links';
import { findPick, words } from '@/lib/client/picks';
import { senderName } from '@/lib/client/sender';
import { findKept, upsertKept, type KeptGift as Kept } from '@/lib/client/storage';
import { ApiError, ClaimPendingError, claimSubmit, getHistory, getHolding, getHoldingSince, getQuotes, holdingSend } from '@/lib/client/api';
import { moveErrorWords, partialCashOutWords } from '@/lib/client/move-errors';
import { signWithKey } from '@/lib/client/tx';
import type { HoldingResponse } from '@/lib/api-contract';
import type { PickQuote } from '@/lib/types';
import { EXCHANGES, whatsAppSelf } from './Where';
import { BANK_LABEL, BankPayout, usePajBanks, type BankAccount } from './BankPayout';

type Mode = 'view' | 'confirm-send' | 'cashout' | 'busy' | 'sent-on' | 'cashed' | 'error';

export function KeptGift({ pk, from, pickId }: { pk: string; from?: string; pickId?: string }) {
  const [state, setState] = useState<'loading' | 'bad' | 'ok'>('loading');
  const [kept, setKept] = useState<Kept | null>(null);
  const [quote, setQuote] = useState<PickQuote | null>(null);
  const [holding, setHolding] = useState<HoldingResponse | null>(null);
  const [mode, setMode] = useState<Mode>('view');
  const [addr, setAddr] = useState('');
  const [exchange, setExchange] = useState<string>(EXCHANGES[0]);
  const paj = usePajBanks();
  const [account, setAccount] = useState<BankAccount | null>(null);
  const toBank = !!paj?.enabled && exchange === BANK_LABEL;
  const pajSeen = useRef(false);
  useEffect(() => {
    if (!paj || pajSeen.current) return;
    pajSeen.current = true;
    if (paj.enabled) setExchange(BANK_LABEL);
  }, [paj]);
  const [newLink, setNewLink] = useState('');
  const [newPk, setNewPk] = useState('');
  const [newSaved, setNewSaved] = useState(false);
  const [msg, setMsg] = useState('');
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const [leftBehind, setLeftBehind] = useState(0);
  const [cashing, setCashing] = useState(false);
  const [stays, setStays] = useState(false);
  // Opened on a new phone, the claim date is unknown until the chain says (so no made-up "today").
  const [dateKnown, setDateKnown] = useState(true);
  const seen = useRef(false);

  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    // After a reload the fragment is gone: this tab's sessionStorage copy, else this phone's kept record.
    const stored = findKept(pk)?.seed;
    const seed = decodeFragment(window.location.hash) ?? recallLinkSeed('kept', pk) ?? (stored ? bs58.decode(stored) : null);
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    if (!seed || keypairFromSeed(seed).publicKey.toBase58() !== pk) { setState('bad'); return; }
    rememberLinkSeed('kept', pk, seed);
    let k = findKept(pk);
    if (!k) {
      // Opened on a new phone: remember it here too. Amount at claim time is unknown on this device.
      k = { pubkey: pk, seed: bs58.encode(seed), link: `${window.location.origin}/k/${pk}${window.location.search}#${bs58.encode(seed)}`, pickId: pickId ?? 'usdc', from, claimedAt: Date.now(), saved: true };
      upsertKept(k);
      setDateKnown(false);
    }
    setKept(k);
    setState('ok');
  }, [pk, from, pickId]);

  const pick = useMemo(() => (kept ? findPick(kept.pickId) : undefined), [kept]);
  useEffect(() => {
    if (!pick) return;
    getQuotes([pick.id]).then((q) => setQuote(q.quotes[0] ?? null)).catch(() => setQuote(null));
  }, [pick]);

  const loadHolding = useCallback(() => getHolding(pk).then((h) => {
    setHolding(h);
    // Found empty: nothing left for a reload to recover.
    if (h.lamports === 0 && h.tokens.every((t) => t.amountRaw === '0')) forgetLinkSeed('kept', pk);
  }).catch(() => undefined), [pk]);
  // Claim-time naira price per token. This phone recorded ngnAtClaim when it claimed; on another phone, read the
  // CoinGecko price time from the claim memo and look up that day's naira price in /api/cg/history.
  const [claimUnitNgn, setClaimUnitNgn] = useState<number | null>(null);
  const sinceTried = useRef(false);
  useEffect(() => {
    if (state !== 'ok' || !kept || kept.ngnAtClaim || sinceTried.current) return;
    sinceTried.current = true;
    (async () => {
      const h = await getHoldingSince(pk);
      setHolding(h);
      if (!h.since) return;
      const tok = h.tokens.find((t) => t.pickId === kept.pickId) ?? h.tokens.find((t) => t.amountRaw !== '0');
      const id = tok?.pickId ?? kept.pickId;
      const days = Math.max(7, Math.ceil((Date.now() / 1000 - h.since.priceTs) / 86_400) + 2);
      const hist = await getHistory(id, days);
      const unit = priceNgnAt(hist.points, h.since.priceTs);
      if (!unit) return;
      setClaimUnitNgn(unit);
      if (tok && tok.uiAmount > 0) {
        const nk = { ...kept, ngnAtClaim: tok.uiAmount * unit, qtyUi: kept.qtyUi ?? tok.uiAmount, claimedAt: (h.since.blockTime ?? h.since.priceTs) * 1000 };
        upsertKept(nk);
        setKept(nk);
        setDateKnown(true);
      }
    })().catch(() => undefined);
  }, [state, kept, pk]);
  useEffect(() => {
    if (state !== 'ok') return;
    void loadHolding();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void loadHolding(); }, 30_000);
    return () => clearInterval(t);
  }, [state, loadHolding]);

  const move = async (to: string, how: 'link' | 'exchange') => {
    if (!kept) return false;
    setMode('busy'); setMsg('');
    let sent = false;
    try {
      const plan = await holdingSend({ from: pk, to, mode: how });
      if (plan.sim && !plan.sim.ok) throw new Error(plan.sim.err ?? 'OTHER');
      sent = true;
      await claimSubmit({ signedTxBase64: signWithKey(plan.txBase64, keypairFromSeed(bs58.decode(kept.seed))) });
      void loadHolding();
      return true;
    } catch (e) {
      // Sent but not seen yet: its own words say so (never "nothing moved").
      setMsg(e instanceof ClaimPendingError ? e.message : moveErrorWords(e, { sent }).text);
      setMode('error');
      return false;
    }
  };

  const sendOn = async () => {
    if (!kept) return;
    setNewSaved(false);
    const seed = newSeed();
    const to = keypairFromSeed(seed).publicKey.toBase58();
    const link = keptLink(to, seed, { pick: kept.pickId });
    // Keep the new seed on this phone BEFORE anything moves, so a closed tab can't lose the gift.
    upsertKept({ pubkey: to, seed: bs58.encode(seed), link, pickId: kept.pickId, fromGift: pk, claimedAt: Date.now(), saved: false });
    setNewLink(link); setNewPk(to);
    if (await move(to, 'link')) { forgetLinkSeed('kept', pk); setMode('sent-on'); }
  };

  // Cash out: ask for the next step, sign, send, wait for it to confirm, repeat. Each step is built from what the
  // link holds now, so a reload or a failed step just picks up where it stopped.
  const cashOut = async () => {
    const to = toBank ? (account?.address ?? '') : addr.trim();
    if (toBank && !account) return;
    try { new PublicKey(to); } catch { setMsg("That address doesn't look right. Copy it again from your app."); return; }
    if (!kept) return;
    setMode('busy'); setCashing(true); setMsg(''); setProgress(null);
    const key = keypairFromSeed(bs58.decode(kept.seed));
    const sold: string[] = [];
    let done = 0;
    let total = 1;
    let leftUnpriced = 0;
    let sent = false;
    try {
      for (let guard = 0; guard < 25; guard++) {
        let plan;
        try {
          plan = await holdingSend({ from: pk, to, mode: 'exchange', skip: sold });
        } catch (e) {
          // After at least one step, "nothing (left) to cash out" means we're finished.
          if (done > 0 && e instanceof ApiError && e.status === 409 && /nothing|empty/i.test(e.message)) break;
          throw e;
        }
        leftUnpriced = plan.step?.unpriced.length ?? 0;
        setLeftBehind(leftUnpriced);
        total = Math.max(total, done + (plan.step?.remaining ?? 1));
        setProgress({ n: done + 1, total });
        if (plan.sim && !plan.sim.ok) throw new Error(plan.sim.err ?? 'OTHER');
        sent = true;
        await claimSubmit({ signedTxBase64: signWithKey(plan.txBase64, key) });
        done++;
        sent = false;
        if (plan.step?.kind === 'swap' && plan.swap) sold.push(plan.swap.mint);
        if (!plan.step || plan.step.kind === 'final') break;
      }
      void loadHolding();
      if (!leftUnpriced) forgetLinkSeed('kept', pk);
      setMode('cashed');
    } catch (e) {
      const why = moveErrorWords(e, { sent });
      if (e instanceof ClaimPendingError) setMsg(done > 0 ? `${done} of ${total} parts went through. The next part was sent but hasn't shown up yet. Wait a minute, then tap Cash out again to finish.` : e.message);
      else setMsg(done > 0 ? partialCashOutWords(done, total, why) : why.text);
      void loadHolding();
      setMode('error');
    } finally {
      setProgress(null); setCashing(false);
    }
  };

  if (state === 'loading') return <Screen><Skeleton className="mt-20 h-12 w-48" /></Screen>;
  if (state === 'bad' || !kept || !pick) {
    return (
      <Screen>
        <div className="flex flex-1 flex-col justify-center text-center">
          <h1 className="title">This link is missing a piece</h1>
          <p className="mt-2 text-muted-foreground">Open the whole link from your WhatsApp chat with yourself.</p>
        </div>
      </Screen>
    );
  }

  const w = words(pick);
  // Live value from chain + CoinGecko; before it loads, the quantity recorded on this phone at claim time.
  const giftNgn = holding ? holding.tokens.reduce((s, t) => s + (t.valueNgn ?? 0), 0) : null;
  const nowNgn = holding ? (giftNgn || holding.totalNgn) : (kept.qtyUi != null && quote ? kept.qtyUi * quote.priceNgn : null);
  const heldQty = holding?.tokens.find((t) => t.pickId === kept.pickId)?.uiAmount ?? kept.qtyUi;
  const thenNgn = kept.ngnAtClaim ?? (claimUnitNgn != null && heldQty ? heldQty * claimUnitNgn : null);
  const pct = nowNgn != null && thenNgn ? formatPct(((nowNgn - thenNgn) / thenNgn) * 100) : null;
  // Dollar value of what can be cashed out (priced coins), for the bank estimate.
  const heldUsd = holding ? holding.tokens.reduce((s, t) => s + (t.priceUsd ? t.uiAmount * t.priceUsd : 0), 0) || null : null;
  const empty = holding != null && holding.lamports === 0 && holding.tokens.every((t) => t.amountRaw === '0');

  // The key holds nothing (cashed out or sent on, here or on another phone): no ₦0 chart, no buttons that can't work.
  if (empty && (mode === 'view' || mode === 'error')) {
    return (
      <Screen>
        <Wordmark />
        <div className="flex flex-1 flex-col items-center justify-center text-center enter">
          <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-muted text-3xl text-muted-foreground">○</span>
          <h1 className="title mt-5">This link is empty</h1>
          <p className="mt-2 text-muted-foreground">It was cashed out or sent on. There&apos;s nothing left to keep here.</p>
        </div>
        <BottomActions>
          <LinkButton href="/">Go to Dash home</LinkButton>
        </BottomActions>
      </Screen>
    );
  }

  if (mode === 'confirm-send') {
    return (
      <Screen>
        <BackButton onClick={() => setMode('view')} />
        <h1 className="title mt-1">Send the whole gift to a new link?</h1>
        <p className="mt-2 text-muted-foreground">Everything in this link moves to a new link. Whoever you give the new link to gets all of it. This link will be empty.</p>
        <BottomActions>
          <Button onClick={() => void sendOn()}>Yes, make the new link</Button>
          <Button variant="ghost" onClick={() => setMode('view')}>No, keep it here</Button>
        </BottomActions>
      </Screen>
    );
  }
  if (mode === 'sent-on') {
    // The new link lives only in this phone's storage until she shares or saves it.
    const saveNew = () => {
      setNewSaved(true);
      const k = findKept(newPk);
      if (k) upsertKept({ ...k, saved: true });
    };
    return (
      <Screen>
        <Wordmark />
        <h1 className="title mt-8">Sent on</h1>
        <p className="mt-2 text-muted-foreground">Share the new link now. Until you share or save it, it only lives on this phone. Whoever opens it gets the whole gift. This link is now empty.</p>
        <BottomActions>
          <LinkButton href={whatsappShareUrl('A gift for you', newLink)}>Share on WhatsApp</LinkButton>
          <a href={whatsAppSelf(newLink, senderName(kept.from ?? from))} target="_blank" rel="noopener noreferrer" onClick={saveNew}
            className="inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] border-[1.5px] border-input px-[18px] font-[650] text-primary">
            {newSaved ? 'Saved. Send it again' : 'Save it to my WhatsApp first'}
          </a>
          <LinkButton variant="ghost" href="/">Done</LinkButton>
        </BottomActions>
      </Screen>
    );
  }
  if (mode === 'cashed') {
    return (
      <Screen>
        <Wordmark />
        {toBank && account ? (
          <>
            <h1 className="title mt-8">On its way to your bank</h1>
            <p className="mt-2 text-muted-foreground">Paj pays it as naira to {account.accountName} ({account.bank} ••••{account.last4}), usually within minutes, at Paj&apos;s rate when it pays.</p>
          </>
        ) : (
          <>
            <h1 className="title mt-8">On its way to {exchange}</h1>
            <p className="mt-2 text-muted-foreground">It arrives as dollars (USDC). Sell it for naira in the {exchange} app.</p>
          </>
        )}
        {leftBehind > 0 ? <Note className="mt-4">{leftBehind === 1 ? 'One coin' : `${leftBehind} coins`} had no CoinGecko price, so we couldn&apos;t promise an amount. {leftBehind === 1 ? 'It stays' : 'They stay'} in your link.</Note> : null}
        <BottomActions><LinkButton href="/">Done</LinkButton></BottomActions>
      </Screen>
    );
  }
  if (mode === 'cashout' || (mode === 'error' && (addr || account)) || cashing) {
    return (
      <Screen>
        <BackButton onClick={() => { setMode('view'); setMsg(''); }} />
        <h1 className="title mt-1">Cash out</h1>
        <p className="mt-2 text-muted-foreground">{toBank
          ? <>We change it to dollars first, at CoinGecko&apos;s price or better, or nothing moves. Paj then pays it into your account as naira.</>
          : <>Paste your {exchange} address for USDC on Solana. We change your gift to dollars at CoinGecko&apos;s price or better, or nothing moves.</>}</p>
        <div className="mt-5 flex flex-col gap-4">
          <div role="radiogroup" aria-label="Where the money goes" className="flex flex-wrap gap-2">
            {[...(paj?.enabled ? [BANK_LABEL] : []), ...EXCHANGES].map((x) => (
              <button key={x} type="button" role="radio" aria-checked={exchange === x} aria-label={x} disabled={mode === 'busy'} onClick={() => { setExchange(x); setMsg(''); }} className={cx('min-h-12 rounded-full border-[1.5px] px-4 text-sm font-semibold', exchange === x ? 'border-primary bg-secondary' : 'border-input')}>{x}</button>
            ))}
          </div>
          {toBank ? (
            <BankPayout usd={heldUsd} account={account} onAccount={setAccount} />
          ) : (
          <Field label="USDC (Solana) deposit address" htmlFor="cash-addr">
            <input id="cash-addr" className={inputCls} value={addr} onChange={(e) => setAddr(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          )}
          {msg ? <Note>{msg}</Note> : null}
        </div>
        {mode === 'busy' && progress ? <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">{progress.total > 1 ? `Changing to dollars: ${progress.n} of ${progress.total}` : 'Changing to dollars'}</p> : null}
        <BottomActions><Button onClick={() => void cashOut()} disabled={(toBank ? !account : !addr.trim()) || mode === 'busy'}>{mode === 'busy' ? 'Moving it…' : `Cash out ${formatNaira(nowNgn)}`}</Button></BottomActions>
      </Screen>
    );
  }

  return (
    <Screen>
      <Wordmark><span className="text-sm text-muted-foreground">From {senderName(kept.from ?? from)}{dateKnown ? ` · ${formatDateWAT(kept.claimedAt)}` : ''}</span></Wordmark>
      <div className="enter pt-8">
        <p className="text-lg text-muted-foreground">Your {w.receipt} gift is now worth</p>
        <p className="title-xl mt-1" aria-label={nairaAria(nowNgn)}>{nowNgn == null ? <Skeleton className="h-12 w-48" /> : formatNaira(nowNgn)}</p>
        {pct && !empty ? (
          <p className={cx('tabular mt-1 font-semibold', pct.dir === 'up' && 'text-up', pct.dir === 'down' && 'text-down')}>
            {pct.text} <span className="font-normal text-muted-foreground">since you got it ({formatNaira(thenNgn)})</span>
          </p>
        ) : null}
      </div>
      <div className="enter-2 mt-6 rounded-[20px] border border-border bg-card p-4">
        <Sparkline points={quote?.sparkline7d} dir={formatPct(quote?.change7dPct).dir} width={320} height={80} />
        <div className="mt-2 flex justify-between text-[13px] text-muted-foreground"><span>7 days ago</span><span>Today</span></div>
      </div>
      <Caption className="mt-3">Prices go up and down. <CgCredit parts={quote ? quoteParts(quote) : holding ? [{ source: holding.priceSource, ts: holding.ts }] : []} />.</Caption>
      <Note className="mt-4">This link holds your gift. Keep it private, like cash in an envelope.</Note>
      {mode === 'error' && msg ? <Note className="mt-3">{msg}</Note> : null}
      <BottomActions>
        <Button onClick={() => { setMsg(''); setMode('confirm-send'); }} disabled={mode === 'busy' || empty || !holding}>{mode === 'busy' ? 'Moving it…' : 'Send it on'}</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="ghost" onClick={() => { setMsg(''); setMode('cashout'); }} disabled={mode === 'busy' || empty || !holding}>Cash out</Button>
          <Button variant="ghost" onClick={() => setStays(true)} disabled={mode === 'busy'}>Keep it in this link</Button>
        </div>
        <p role="status" className={cx('text-center text-sm text-muted-foreground', !stays && '-mt-2')}>{stays ? 'Your gift stays here. Open this link again any time.' : ''}</p>
      </BottomActions>
    </Screen>
  );
}
