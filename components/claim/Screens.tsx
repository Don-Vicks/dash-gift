'use client';
// Promise, price moved, progress, receipt, thank you, opened / empty, bad link, nothing moved, demo result.
import { Fragment, useEffect, useState } from 'react';
import type { Pick } from '@/lib/types';
import type { ClaimPlanResponse, GiftHistory } from '@/lib/api-contract';
import { BackButton, BottomActions, Button, Caption, CgCredit, CheckIcon, ChatIcon, LinkButton, Note, Row, Screen, cx, inputCls } from '@/components/ui';
import { Confetti } from '@/components/Confetti';
import {
  floorNaira100, formatMinimum, formatNaira, formatNairaPrice, formatNairaReceived, formatPct, formatPromise, formatQty, formatTimeWAT, formatUsd, formatDateWAT, nairaAria, type CgPart,
  promiseBasis,
} from '@/lib/client/format';
import { capFirst, greet, isNamed } from '@/lib/client/sender';
import { SHOWCASE_GIFT_PUBKEY } from '@/lib/solana/constants';
import { qtyWords, words } from '@/lib/client/picks';
import { demoRows, floorMaths, type DemoRowData } from '@/lib/client/demo-rows';
import { whatsappShareUrl } from '@/lib/client/gift';
import { explorerInspectorUrl } from '@/lib/solana/demo-attack';
import { BANK_LABEL, useBankNaira } from './BankPayout';

export const QUOTE_LOCK_S = 30;

export function expiresAtMs(plan: ClaimPlanResponse, receivedAt: number): number {
  const e = plan.quoteExpiresAt;
  if (Number.isFinite(e) && e > 0) {
    const ms = e < 1e12 ? e * 1000 : e;
    // Guard against clock skew: never more than the lock from when we got it.
    return Math.min(ms, receivedAt + QUOTE_LOCK_S * 1000);
  }
  return receivedAt + QUOTE_LOCK_S * 1000;
}

// Worked out from `until` on every render, so a fresh price lock shows its full time at once (a stored count
// read 0 for one render after "see the new price" and fired "price moved" straight back).
function useSecondsLeft(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export type KeptIn = 'link' | 'phantom' | 'bank';
const keptLabel = (k: KeptIn, exchange?: string) => (k === 'link' ? 'Your own new link' : k === 'phantom' ? 'Phantom' : exchange && exchange !== 'Other' ? exchange : 'Your cash-out app');

function unitPriceNgn(plan: ClaimPlanResponse) {
  return plan.expectedOutUi > 0 ? plan.expectedNgn / plan.expectedOutUi : null;
}

export function PromiseScreen({ from, giftNgn, pick, plan, until, keptIn, exchange, credit, onConfirm, onExpired, onBack, demo, busy }: {
  from: string; giftNgn: number | null; pick: Pick; plan: ClaimPlanResponse; until: number; keptIn: KeptIn; exchange?: string;
  credit?: CgPart[];  // defaults to the plan's own price source and time
  onConfirm: () => void; onExpired: () => void; onBack: () => void; demo?: boolean; busy?: boolean;
}) {
  const left = useSecondsLeft(until);
  const w = words(pick);
  const toBank = keptIn === 'bank' && exchange === BANK_LABEL && pick.id === 'usdc';
  const bankNgn = useBankNaira(toBank ? plan.expectedOutUi : null);
  useEffect(() => { if (left === 0 && !busy) onExpired(); }, [left, busy, onExpired]);
  return (
    <Screen>
      {demo ? <DemoBanner /> : null}
      <div className="flex items-center justify-between">
        <BackButton onClick={onBack} />
        <span className={cx('tabular inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold', left > 5 ? 'bg-secondary text-secondary-foreground' : 'bg-accent text-accent-foreground')} aria-live="off">
          <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          Price held · {left} s
        </span>
      </div>
      <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-gold-text">Our promise</p>
      <h1 className="title mt-1">You&apos;ll get {formatMinimum(plan.floorNgn)} of {w.short}, or nothing happens.</h1>
      <p className="mt-1 text-sm text-muted-foreground">{capFirst(promiseBasis(pick.id, plan.floorUi))}.</p>

      <div className="mt-5 rounded-[20px] border border-border bg-card px-4 py-1.5">
        <Row label={`Gift from ${from}`} value={formatNaira(giftNgn)} />
        {pick.id !== 'usdc' ? <Row label={`${w.short} price now`} value={`${formatNairaPrice(unitPriceNgn(plan))} per ${w.one}`} /> : null}
        {/* Rounded to the nearest ₦10, as the simulation, receipt and thank-you show it: one figure all the way through. */}
        <Row label="You get about" value={<>{formatNairaReceived(plan.expectedNgn)} <span className="text-muted-foreground">({qtyWords(pick, formatQty(plan.expectedOutUi), plan.expectedOutUi)})</span></>} />
        {/* Bank cash-out: the promise is in dollars and the bank figure is the bold line, so two naira figures never compete. */}
        {bankNgn != null
          ? <Row label="Our promise (in dollars)" value={`the full ${formatUsd(plan.floorUi)}`} />
          : <Row label="At least" value={formatNaira(floorNaira100(plan.floorNgn))} strong />}
        <Row label="It goes to" value={keptLabel(keptIn, exchange)} />
        {bankNgn != null ? <Row label="Lands in your bank" value={`about ${formatNairaReceived(bankNgn)}`} strong /> : null}
        <Row label="Cost to you" value="Free" />
      </div>
      {bankNgn != null ? <Caption className="mt-3">Paj pays naira at its own rate today, so expect about {formatNairaReceived(bankNgn)}. Our promise is that the full {formatUsd(plan.floorUi)} reaches Paj, or nothing moves.</Caption> : null}
      <Caption className="mt-3">
        If the price falls below that before it lands, nothing moves and your {formatNaira(giftNgn)} stays safe{keptIn === 'link' ? ' in the link' : ''}.{' '}
        <CgCredit parts={credit ?? [{ source: plan.priceSource, ts: plan.priceTs }]} />.
      </Caption>
      <BottomActions sticky>
        <Button onClick={onConfirm} disabled={busy || left === 0}>{demo ? 'Run it, no money' : 'Yes, get my gift'}</Button>
      </BottomActions>
    </Screen>
  );
}

export function PriceMovedSheet({ pick, wasNgn, nowNgn, floorNgn, onRefresh, onPickOther, busy }: {
  pick: Pick; wasNgn: number | null; nowNgn: number | null; floorNgn: number | null; onRefresh: () => void; onPickOther: () => void; busy?: boolean;
}) {
  const w = words(pick);
  const pct = wasNgn && nowNgn ? formatPct(((nowNgn - wasNgn) / wasNgn) * 100) : null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="moved-title">
      <div className="sheet-in w-full max-w-[440px] rounded-t-[28px] bg-card px-5 pb-7 pt-3 text-card-foreground">
        <div aria-hidden className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-border" />
        <h2 id="moved-title" className="font-display text-[22px] font-bold leading-7">The price moved</h2>
        <p className="mt-1 text-muted-foreground">{w.short} changed a little while you were deciding. Nothing has moved yet.</p>
        {pick.id !== 'usdc' ? (
          <div className="mt-4 rounded-[20px] border border-border px-4 py-1.5">
            <Row label="Was" value={`${formatNairaPrice(wasNgn)} per ${w.one}`} />
            <Row label="Now" value={<>{formatNairaPrice(nowNgn)} per {w.one} {pct ? <span className={cx('ml-1 text-[13px]', pct.dir === 'up' && 'text-up', pct.dir === 'down' && 'text-down')}>{pct.text}</span> : null}</>} />
            {floorNgn ? <Row label="You still get" value={formatMinimum(floorNgn)} strong /> : null}
          </div>
        ) : null}
        <div className="mt-6 flex flex-col gap-2">
          <Button onClick={onRefresh} disabled={busy}>{busy ? 'Getting the new price…' : 'Tap to see the new price'}</Button>
          <Button variant="link" onClick={onPickOther}>Pick something else</Button>
        </div>
      </div>
    </div>
  );
}

export function Working({ pick, step }: { pick: Pick; step: 0 | 1 | 2 }) {
  const steps = ['Checking the price', `Getting your ${words(pick).receipt}`, 'Done'];
  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-center" aria-live="polite">
        <h1 className="title">Almost there</h1>
        <div className="progress-line mt-6"><span style={{ width: `${((step + 1) / 3) * 100}%` }} /></div>
        <ol className="mt-6 flex flex-col gap-3">
          {steps.map((s, i) => (
            <li key={s} className={cx('flex min-h-8 items-center gap-3', i > step && 'text-muted-foreground')}>
              <span className={cx('flex h-6 w-6 items-center justify-center rounded-full text-xs', i < step || step === 2 ? 'bg-primary text-primary-foreground' : i === step ? 'border-2 border-primary' : 'border-2 border-border')}>
                {i < step || step === 2 ? <CheckIcon size={14} /> : null}
              </span>
              {s}
            </li>
          ))}
        </ol>
        <Caption className="mt-8">Keep this page open. If anything goes wrong, nothing moves and your gift stays safe.</Caption>
      </div>
    </Screen>
  );
}

export function Receipt({ pick, receivedNgn, receivedUi, floorNgn, floorUi, priceTs, keptIn, exchange, signature, keptLink, from, onNext, onSave, demo }: {
  pick: Pick; receivedNgn: number; receivedUi: number; floorNgn: number; priceTs: number; keptIn: KeptIn; exchange?: string;
  /** The asserted amount in the pick's units: digital dollars name it ("the full $14.75"), as the Promise screen did. */
  floorUi?: number;
  signature?: string; keptLink?: string; from: string; onNext: () => void; onSave?: () => void;
  /** Demo: a sample of the real receipt, built from the simulated plan. Nothing was received. */
  demo?: boolean;
}) {
  const w = words(pick);
  const toBank = keptIn === 'bank' && exchange === BANK_LABEL;
  const bankNgn = useBankNaira(toBank && pick.id === 'usdc' ? receivedUi : null);
  return (
    <Screen className="relative overflow-hidden">
      {demo ? <DemoBanner label="Demo receipt · no money moved" /> : <Confetti />}
      <div className={cx('enter text-center', demo ? 'pt-4' : 'pt-10')}>
        <span aria-hidden className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground"><CheckIcon size={28} /></span>
        <p className="mt-4 text-lg text-muted-foreground">{demo ? 'You’d get' : 'You got'}</p>
        <p className="title-xl" aria-label={nairaAria(receivedNgn)}>{formatNairaReceived(receivedNgn)}</p>
        <p className="text-lg font-[650]">of {w.receipt}</p>
        <p className="mt-1 text-sm text-muted-foreground tabular">{qtyWords(pick, formatQty(receivedUi), receivedUi)}, at CoinGecko&apos;s price at {formatTimeWAT(priceTs)}</p>
      </div>
      <div className="enter-2 mt-6 rounded-[20px] border border-border bg-card px-4 py-1.5">
        <Row label="We promised" value={formatMinimum(floorNgn)} />
        <Row label={demo ? 'You’d receive about' : 'You received'} value={<span className="text-up">{formatNairaReceived(receivedNgn)} ✓</span>} strong />
        <Row label="It went to" value={keptLabel(keptIn, exchange)} />
        {bankNgn != null ? <Row label={demo ? 'Would land in your bank' : 'On its way to your bank'} value={`about ${formatNairaReceived(bankNgn)}`} strong /> : null}
        {signature ? <Row label="Proof" value={<a className="text-primary underline underline-offset-[3px]" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noopener noreferrer">View on Solscan ↗</a>} /> : null}
      </div>
      <Caption className="mt-3">We promised {formatPromise(floorNgn, pick.id, floorUi)}.</Caption>
      {toBank ? <Note className="mt-3">{demo ? 'Paj would pay' : 'Paj is paying'} this into your bank account as naira, usually within minutes, at Paj&apos;s rate when it pays.</Note> : null}
      <BottomActions>
        {keptIn === 'link' && keptLink ? (
          <>
            <LinkButton variant="soft" href={whatsappShareUrl(`My Dash gift from ${from}. Keep this private, it's like cash: ${keptLink}`)} target="_blank" rel="noopener noreferrer" onClick={onSave}><ChatIcon />Save it to my WhatsApp</LinkButton>
            <Caption className="text-center">Sends the link to your “Message yourself” chat. Keep it private.</Caption>
          </>
        ) : null}
        <Button onClick={onNext}>{demo ? 'Next: say thank you (demo)' : 'Say thank you'}</Button>
      </BottomActions>
    </Screen>
  );
}

export function ThankYou({ from, receivedNgn, pick, demo }: { from: string; receivedNgn: number; pick: Pick; demo?: boolean }) {
  const [words_, setWords] = useState('');
  const w = words(pick);
  const today = formatDateWAT(Date.now());
  // The link's page carries the og:image receipt card (/api/og/receipt). No secrets in it: amount and pick name only.
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const cardUrl = `${origin}/thanks?${new URLSearchParams({ n: String(Math.round(receivedNgn)), p: w.receipt })}`;
  const thanks = isNamed(from) ? `Thank you, ${from}` : 'Thank you';
  const text = `${thanks}. I got ${formatNairaReceived(receivedNgn)} of ${w.receipt} with Dash.${words_.trim() ? ` ${words_.trim()}` : ''} ${cardUrl}`;
  return (
    <Screen>
      {demo ? <DemoBanner label="Demo thank-you · no money moved" /> : null}
      <h1 className={cx('title', demo ? 'pt-2' : 'pt-6')}>Tell {from} thank you</h1>
      <p className="mt-2 text-muted-foreground">{demo ? 'In a real gift, we’d put this card in your WhatsApp chat.' : <>We&apos;ll put this card in your chat.</>}</p>
      <div className="mt-5 overflow-hidden rounded-[20px] border border-border bg-card">
        <div className="bg-primary px-5 py-6 text-primary-foreground">
          <p className="font-display text-2xl font-extrabold tracking-[-0.02em]">{thanks}</p>
          <p className="mt-1 tabular">I got {formatNairaReceived(receivedNgn)} of {w.short}</p>
          {words_.trim() ? <p className="mt-2 break-words italic">“{words_.trim()}”</p> : null}
        </div>
        <div className="flex justify-between px-5 py-3 text-[13px] text-muted-foreground"><span>dash<span className="text-gold-text">.</span></span><span>{today}</span></div>
      </div>
      <label htmlFor="ty-words" className="mt-5 text-sm font-medium text-muted-foreground">Add a few words</label>
      <input id="ty-words" className={cx(inputCls, 'mt-1.5')} value={words_} onChange={(e) => setWords(e.target.value)} placeholder="God bless you" maxLength={140} />
      <Caption className="mt-5">Pass the joy on. Send a Dash to someone, in naira, from this phone.</Caption>
      {demo ? (
        <BottomActions>
          <LinkButton href={whatsappShareUrl(`Merry Christmas! See how a ₦20,000 Dash gift opens. It's a demo, no money moves: ${origin}/demo`)} target="_blank" rel="noopener noreferrer"><ChatIcon />Send this demo to a friend</LinkButton>
          <LinkButton variant="ghost" href="/?send=1">Send your own Dash</LinkButton>
          <Caption className="text-center">That was the whole demo. No wallet, no money moved.</Caption>
        </BottomActions>
      ) : (
      <BottomActions>
        <LinkButton href={whatsappShareUrl(text)} target="_blank" rel="noopener noreferrer"><ChatIcon />Say thank you</LinkButton>
        <LinkButton variant="ghost" href="/?send=1">Send a Dash back</LinkButton>
      </BottomActions>
      )}
    </Screen>
  );
}

export function Opened({ from, keptHref }: { from: string; keptHref?: string }) {
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center text-center enter">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-secondary-foreground"><CheckIcon size={30} /></span>
        <h1 className="title mt-5">This gift has already been opened</h1>
        <p className="mt-2 text-muted-foreground">{capFirst(from)}&apos;s Dash has been opened.</p>
        <Note className="mt-5 text-left">If it wasn&apos;t you, ask {from}. Only someone with the link could open it.</Note>
      </div>
      <BottomActions>
        {keptHref ? <LinkButton href={keptHref}>See my gift</LinkButton> : (
          <LinkButton href={whatsappShareUrl(`${greet(from)} about the Dash you sent me.`)} target="_blank" rel="noopener noreferrer"><ChatIcon />Message {from}</LinkButton>
        )}
        <LinkButton variant="ghost" href="/?send=1">Send your own Dash</LinkButton>
      </BottomActions>
    </Screen>
  );
}

/** Empty gift key that this phone didn't open: never funded, taken back by the sender, or (unknown) either. */
export function GiftEmpty({ from, why }: { from: string; why?: Exclude<GiftHistory, 'opened'> }) {
  const copy = why === 'never-funded'
    ? { title: 'This gift hasn’t been filled yet', body: `Ask ${isNamed(from) ? from : 'the sender'}. Nothing has moved.`, msg: `${greet(from)} the Dash link you sent me is empty. Did the payment go through?` }
    : why === 'taken-back'
      ? { title: 'The sender took this gift back', body: `${capFirst(from)} took the money back before it was opened. Nothing is lost.`, msg: `${greet(from)} I saw you took the Dash back. All good?` }
      : { title: 'This gift is empty', body: `There's nothing in it now. ${capFirst(from)} can tell you what happened.`, msg: `${greet(from)} the Dash link you sent me is empty.` };
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center text-center enter">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-3xl text-accent-foreground">i</span>
        <h1 className="title mt-5">{copy.title}</h1>
        <p className="mt-2 text-muted-foreground">{copy.body}</p>
      </div>
      <BottomActions>
        <LinkButton href={whatsappShareUrl(copy.msg)} target="_blank" rel="noopener noreferrer"><ChatIcon />Message {from}</LinkButton>
        <LinkButton variant="ghost" href="/?send=1">Send your own Dash</LinkButton>
      </BottomActions>
    </Screen>
  );
}

export function BadLink({ from }: { from: string }) {
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center text-center enter">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-3xl text-accent-foreground">?</span>
        <h1 className="title mt-5">This link is missing a piece</h1>
        <p className="mt-2 text-muted-foreground">Open the whole link from the message. If it still doesn&apos;t work, ask {from} to send it again.</p>
        <Caption className="mt-3">Nothing has moved. The gift is safe.</Caption>
      </div>
      <BottomActions>
        <LinkButton href={whatsappShareUrl(`${greet(from)} the Dash link didn't open. Can you send it again?`)} target="_blank" rel="noopener noreferrer"><ChatIcon />Message {from}</LinkButton>
      </BottomActions>
    </Screen>
  );
}

/** PIN-locked link: ask for the 4 digits the sender gave by voice or SMS. */
export function PinEntry({ from, busy, error, onSubmit }: { from: string; busy: boolean; error: string | null; onSubmit: (pin: string) => void }) {
  const [pin, setPin] = useState('');
  const ok = /^\d{4}$/.test(pin);
  return (
    <Screen>
      <form className="flex flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit(pin); }}>
        <div className="flex flex-1 flex-col items-center justify-center text-center enter">
          <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-3xl text-secondary-foreground">#</span>
          <h1 className="title mt-5">{capFirst(from)} locked this gift with a PIN</h1>
          <p className="mt-2 text-muted-foreground">{capFirst(from)} will tell you the 4 numbers by call or SMS.</p>
          <label htmlFor="gift-pin" className="sr-only">PIN</label>
          <input id="gift-pin" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={4} value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} aria-describedby="gift-pin-msg" aria-invalid={!!error}
            className={cx(inputCls, 'tabular mt-6 w-44 text-center font-display text-[32px] font-extrabold tracking-[0.35em]')} />
          <p id="gift-pin-msg" role={error ? 'alert' : undefined} className={cx('mt-3 min-h-5 text-sm', error ? 'text-accent-foreground' : 'text-muted-foreground')}>
            {error ?? 'Nothing moves until you choose.'}
          </p>
        </div>
        <BottomActions>
          <Button type="submit" disabled={!ok || busy}>{busy ? 'Checking…' : 'Open my gift'}</Button>
          <LinkButton variant="link" href={whatsappShareUrl(`${greet(from)} what's the PIN for the Dash?`)} target="_blank" rel="noopener noreferrer">Ask {from} for the PIN</LinkButton>
        </BottomActions>
      </form>
    </Screen>
  );
}

export function NothingMoved({ message, onRetry, onPickOther, title = 'Nothing moved. Your gift is safe.', retryLabel = 'Try again' }: {
  message?: string; onRetry: () => void; onPickOther?: () => void; title?: string; retryLabel?: string;
}) {
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center text-center enter">
        <span aria-hidden className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-3xl text-accent-foreground">i</span>
        <h1 className="title mt-5">{title}</h1>
        <p className="mt-2 text-muted-foreground">{message ?? 'Something got in the way. You can try again now.'}</p>
      </div>
      <BottomActions>
        <Button onClick={onRetry}>{retryLabel}</Button>
        {onPickOther ? <Button variant="link" onClick={onPickOther}>Pick something else</Button> : null}
      </BottomActions>
    </Screen>
  );
}

export function DemoBanner({ onExit, label = 'Demo gift · no money moves' }: { onExit?: () => void; label?: string }) {
  return (
    <div className="mb-2 flex min-h-12 items-center justify-between gap-3 rounded-[14px] bg-accent px-3.5 text-sm font-semibold text-accent-foreground">
      <span>{label}</span>
      {onExit ? <a href="/" onClick={onExit} className="min-h-12 content-center underline underline-offset-[3px]">Exit</a> : <a href="/" className="min-h-12 content-center underline underline-offset-[3px]">Exit</a>}
    </div>
  );
}

export function DemoResult({ pick, plan, giftPubkey, usdcIn, onAnother, onContinue, onShortFill }: {
  pick: Pick; plan: ClaimPlanResponse; giftPubkey: string; onAnother: () => void;
  /** Dollars the plan was built for (the floor maths in "For the curious" uses it). */
  usdcIn?: number | null;
  /** Walk on through the rest of the receiver's screens (demo versions: no wallet, no money). */
  onContinue?: () => void;
  /** Re-plan the same claim with the floor 5% over the CoinGecko promise (demo only): the chain should refuse it. */
  onShortFill?: () => Promise<ClaimPlanResponse>;
}) {
  const ok = plan.sim?.ok === true;
  const [attack, setAttack] = useState<ClaimPlanResponse | null>(null);
  const [attackBusy, setAttackBusy] = useState(false);
  const [attackErr, setAttackErr] = useState<string | null>(null);
  const breakPromise = async () => {
    if (!onShortFill) return;
    setAttackBusy(true); setAttackErr(null);
    try { setAttack(await onShortFill()); }
    catch (e) { setAttack(null); setAttackErr(e instanceof Error ? e.message : String(e)); }
    finally { setAttackBusy(false); }
  };
  const refused = attack?.sim?.ok === false && attack.sim.code === 'PRICE_MOVED';
  const w = words(pick);
  const showcase = process.env.NEXT_PUBLIC_SHOWCASE_TX;
  const unit = pick.symbol || 'tokens';
  const maths = floorMaths(pick, plan, usdcIn);
  return (
    <Screen>
      <DemoBanner />
      <div className="enter pt-4">
        {ok ? (
          <>
            <h1 className="title">Simulated on Solana mainnet ✔</h1>
            <p className="mt-2 text-lg">If this were your gift, you&apos;d get about <b className="tabular">{formatNairaReceived(plan.expectedNgn)}</b> of <b>{w.receipt}</b>.</p>
          </>
        ) : plan.sim?.code === 'COMPUTE' ? (
          <>
            <h1 className="title">This route was too heavy this time</h1>
            <p className="mt-2 text-muted-foreground">The swap for {w.short} needed too many steps for one Solana transaction, so it stopped before the price check. Nothing would move. Try again, or try another pick.</p>
          </>
        ) : (
          <>
            <h1 className="title">The check said no, so nothing would move</h1>
            <p className="mt-2 text-muted-foreground">{!plan.sim ? 'Not simulated this time, so there is no result to show.' : plan.sim.code === 'PRICE_MOVED' ? 'The price moved past the promise. That is the guard working.' : 'The simulation did not pass this time.'}</p>
          </>
        )}
      </div>
      <ul className="enter-2 mt-5 flex flex-col rounded-[20px] border border-border bg-card px-4 py-1.5">
        {demoRows(pick, plan).map((r) => <DemoRow key={r.label} {...r} />)}
      </ul>
      {ok && onShortFill ? (
        <section aria-live="polite" className="mt-4 rounded-[20px] border border-border bg-card p-4 text-[15px] leading-[22px]">
          {attack && refused ? (
            <>
              <h2 className="font-[650]"><span aria-hidden>✘ </span>Solana refused it. Nothing moved.</h2>
              <p className="mt-1 text-muted-foreground">We asked for 5% more {unit} than the CoinGecko price allows. The check inside the transaction said no, so the whole transaction stopped.</p>
              {attack.lhLog ? <pre className="mt-3 whitespace-pre-wrap break-all rounded-[12px] bg-accent px-3 py-2 font-mono text-[12.5px] leading-[18px] text-accent-foreground">{attack.lhLog}</pre> : null}
              {attack.inspectorMessage ? (
                <a className="mt-3 inline-flex min-h-12 items-center text-primary underline underline-offset-[3px]" href={explorerInspectorUrl(attack.inspectorMessage)} target="_blank" rel="noopener noreferrer">Open this exact transaction in Solana Explorer ↗</a>
              ) : null}
            </>
          ) : (
            <>
              <h2 className="font-[650]">Try to break the promise</h2>
              <p className="mt-1 text-muted-foreground">
                {attack ? `The test did not give a clear answer this time (${attack.sim?.ok ? 'it passed' : attack.sim?.err ?? 'not simulated'}). Nothing moved. Try it again.`
                  : attackErr ? `The test could not run this time: ${attackErr}. Nothing moved.`
                  : 'Ask Solana for 5% more than the CoinGecko price allows. The check inside the transaction should refuse it.'}
              </p>
              <Button variant="ghost" className="mt-3" disabled={attackBusy} onClick={() => void breakPromise()}>
                {attackBusy ? 'Asking Solana…' : 'Ask for 5% more than CoinGecko'}
              </Button>
            </>
          )}
        </section>
      ) : null}
      <details className="mt-4 rounded-[20px] border border-border bg-card p-4 text-[15px] leading-[22px]">
        <summary className="min-h-8 cursor-pointer font-[650]">For the curious</summary>
        <p className="mt-2 text-muted-foreground">
          {SHOWCASE_GIFT_PUBKEY
            ? <>We built the real claim transaction for the showcase gift and ran it with <code className="font-mono text-[13px]">simulateTransaction</code> on mainnet.</>
            : <>Simulated against a public stand-in wallet holding USDC (no showcase gift funded yet). We built the same claim transaction a gift would use and ran it with <code className="font-mono text-[13px]">simulateTransaction</code> on mainnet. Nothing was signed or sent.</>}
          {' '}A Lighthouse check inside it refuses any fill below the promise: {formatQty(plan.floorUi)} {unit}, worth {formatPromise(plan.floorNgn, pick.id, plan.floorUi)}.
          {' '}{plan.sim?.unitsConsumed ? `Compute used: ${plan.sim.unitsConsumed.toLocaleString('en-US')}. ` : ''}Size: {plan.sizeBytes} of 1,232 bytes.
        </p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[12.5px] leading-[18px]">
          {[
            [SHOWCASE_GIFT_PUBKEY ? 'showcase gift' : 'stand-in wallet', giftPubkey],
            ['route', plan.route || '--'],
            ['tx size', `${plan.sizeBytes} / 1232 bytes`],
            ['lighthouse floor', `${plan.floorRaw} raw ${pick.symbol} (assertAccountDelta, at least)`],
            ...(maths ? [['floor maths', maths]] : []),
            ['expected out', `${plan.expectedOutRaw} raw ${pick.symbol} (Jupiter quote)`],
            ['simulated in', plan.sim?.receivedRaw != null ? `${plan.sim.receivedRaw} raw ${pick.symbol} (receiver's gain from the swap)` : '--'],
            ['decimals', String(pick.decimals)],
            ['mint', pick.mint],
            ['price', `$${plan.priceUsd} at ${formatDateWAT(plan.priceTs)}, ${formatTimeWAT(plan.priceTs)} WAT (${plan.priceSource ?? 'source unknown'})`],
            ['compute', plan.sim?.unitsConsumed != null ? `${plan.sim.unitsConsumed} CU` : '--'],
            ['memo', plan.memo],
          ].map(([k, v]) => (
            <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-all">{v}</dd></Fragment>
          ))}
        </dl>
        {plan.inspectorMessage ? (
          <p className="mt-2 text-muted-foreground">
            <a className="text-primary underline underline-offset-[3px]" href={explorerInspectorUrl(plan.inspectorMessage)} target="_blank" rel="noopener noreferrer">Open this exact transaction in Solana Explorer ↗</a>
            {' '}It reads the same bytes we simulated and names every step. After about a minute, Explorer&apos;s own re-run may say the transaction is too old; that is expected.
          </p>
        ) : null}
        <p className="mt-2 text-muted-foreground">Run it yourself: <code className="font-mono text-[13px]">pnpm demo-claim --pick {pick.id}</code>{onShortFill ? <> and <code className="font-mono text-[13px]">pnpm attack short-fill</code></> : null}</p>
      </details>
      <BottomActions>
        {ok && onContinue ? (
          <>
            <Button onClick={onContinue}>Next: where to keep it (demo)</Button>
            <Button variant="ghost" onClick={onAnother}>Try another pick</Button>
          </>
        ) : <Button onClick={onAnother}>Try another pick</Button>}
        {showcase ? <LinkButton variant="ghost" href={`https://solscan.io/tx/${showcase}`} target="_blank" rel="noopener noreferrer">See a real gift on Solscan ↗</LinkButton> : null}
      </BottomActions>
    </Screen>
  );
}

function DemoRow({ state, label, value, sub }: DemoRowData) {
  // Short values stay on one line; a long one drops under its label instead of squeezing the label to 3 lines.
  const short = value.length <= 24;
  return (
    <li className="flex min-h-12 items-center gap-3 border-b border-border py-2 last:border-0">
      <span aria-hidden className={cx('flex h-6 w-6 flex-none items-center justify-center rounded-full',
        state === 'ok' ? 'bg-primary text-primary-foreground' : state === 'no' ? 'bg-accent text-accent-foreground' : 'border border-border text-muted-foreground')}>
        {state === 'ok' ? <CheckIcon size={14} /> : state === 'no' ? '!' : '–'}
      </span>
      {/* The label keeps at least 6.5rem: if the value doesn't fit beside it, the value drops under it. The small line
          sits outside the label/value row, so its width can never squeeze the label. */}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="min-w-0 grow basis-[6.5rem] text-[15px]">{label}<span className="sr-only">{state === 'ok' ? ': passed' : state === 'no' ? ': not passed' : ': not checked'}</span></span>
          <span className={cx('tabular ml-auto text-right text-[15px] font-semibold', short ? 'whitespace-nowrap' : 'min-w-0')}>{value}</span>
        </span>
        {sub ? <span className="tabular block text-right text-[12.5px] leading-[18px] text-muted-foreground">{sub}</span> : null}
      </span>
    </li>
  );
}
