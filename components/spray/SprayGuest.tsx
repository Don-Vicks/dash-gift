'use client';
// A guest catching a Spray share (/s/<envelope>#<seed>): name → the catch (SprayCatch: tap a falling note, it flips to a
// random funded share derived from the seed) → the normal claim flow from that share key, with the name in a memo for the party screen. A lost race (share emptied by someone
// else first) moves on to the next funded share. One share per device (soft limit, stored on this phone), marked only
// once a claim confirms, so a failed or expired quote never locks a guest out.
// The seed stays in memory and in this tab's sessionStorage, so "I already have Phantom" survives the wallet connect.
// Late guests ('gone') and phones that already caught ('already') get the live board (LiveGuestBoard) and a way on:
// spray at your own party, or see how it works. Never a dead end.
import bs58 from 'bs58';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomActions, Button, Caption, CgCredit, Field, LinkButton, Note, Screen, Skeleton, Wordmark, inputCls } from '@/components/ui';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import { LiveGuestBoard } from './LiveGuestBoard';
import { SprayCatch, type CatchMiss, type CatchResult } from './SprayCatch';
import type { ClaimPlanRequest, SprayStateResponse } from '@/lib/api-contract';
import { getSpray, sprayClaim } from '@/lib/client/api';
import { decodeFragment } from '@/lib/client/gift';
import { formatNaira } from '@/lib/client/format';
import { goneTitle, isBigShare, isEqualSplitRaw } from '@/lib/client/party-stats';
import { SPRAY_MAX_SHARES, SPRAY_NAME_MAX, caughtHere, cleanName, envelopeKeypair, forgetSeed, getGuestName, markCaught, nextFundedShare, pickFundedShare, recallSeed, rememberSeed, seedShares, setGuestName, sharePubkeys, shareSeed } from '@/lib/client/spray';

// 'air': the falling notes (first catch). 'finding': the plain wait after a lost race. 'again': a lost race landed on a
// different amount from the one she was shown, so she is told before she collects.
type Step = 'loading' | 'bad' | 'mismatch' | 'already' | 'name' | 'air' | 'finding' | 'filling' | 'gone' | 'again' | 'claim';
type Share = { index: number; pubkey: string; usdcRaw: string; ngn: number | null };
type Lookup = { status: 'ok'; share: Share; pool: number[]; big: boolean } | { status: CatchMiss };

export function SprayGuest({ pk, host = 'Your host', message, ngn, shares = 10 }: { pk: string; host?: string; message?: string; ngn?: number; shares?: number }) {
  const [step, setStep] = useState<Step>('loading');
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [pageLink, setPageLink] = useState('');
  const [name, setName] = useState('');
  const [share, setShare] = useState<Share | null>(null);
  const tried = useRef(new Set<number>());
  // The amount the catch showed her (undefined: no catch shown yet), so a lost race that lands elsewhere says so.
  const shown = useRef<number | null | undefined>(undefined);
  const seen = useRef(false);
  // The board the lookup that ended in 'gone' read, so the late guest's board shows at once; and what is left in it.
  const [goneBoard, setGoneBoard] = useState<SprayStateResponse | null>(null);
  const [leftRaw, setLeftRaw] = useState<string | null>(null);

  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    const s = decodeFragment(window.location.hash) ?? recallSeed(pk);
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    if (!s || envelopeKeypair(s).publicKey.toBase58() !== pk) { setStep('bad'); return; }
    rememberSeed(pk, s);
    setSeed(s);
    // The whole link (seed included) for "copy into Phantom's browser"; the address bar no longer has it.
    setPageLink(`${window.location.origin}${window.location.pathname}${window.location.search}#${bs58.encode(s)}`);
    setName(getGuestName());
    setStep(caughtHere(pk) !== undefined ? 'already' : 'name');
  }, [pk]);

  // Look up a share this seed opens and remember it (setShare), but leave the step to the caller. Throws on a network error.
  const lookupNext = useCallback(async (): Promise<Lookup> => {
    if (!seed) return { status: 'filling' };
    const st = await getSpray(pk, shares);
    if (!st.found) return { status: 'filling' };
    // Only shares this seed derives: a stranger's tx naming the envelope can't send a guest to a key it can't open.
    const mine = seedShares(sharePubkeys(seed, SPRAY_MAX_SHARES), st.shares);
    const next = pickFundedShare(mine, tried.current);
    // Funded shares left but none this seed opens: the link was changed on the way (a tampered seed derives other keys).
    if (!next) {
      if (nextFundedShare(st.shares, tried.current)) return { status: 'mismatch' };
      setGoneBoard(st);
      setLeftRaw(mine.filter((x) => x.status === 'funded').reduce((t, x) => t + BigInt(x.usdcRaw), 0n).toString());
      return { status: 'gone' };
    }
    const rate = st.ngnPerUsd;
    const toNgn = (raw: string) => (rate ? (Number(raw) / 1e6) * rate : null);
    const s: Share = { index: next.index, pubkey: next.pubkey, usdcRaw: next.usdcRaw, ngn: toNgn(next.usdcRaw) };
    setShare(s);
    const raws = mine.map((x) => BigInt(x.usdcRaw));
    // The roll shows the other shares' real amounts; an Equal split or no rate has nothing worth rolling.
    const pool = rate && !isEqualSplitRaw(raws) ? mine.filter((x) => x.index !== next.index).map((x) => Math.round(toNgn(x.usdcRaw) as number)) : [];
    return { status: 'ok', share: s, pool, big: isBigShare(BigInt(next.usdcRaw), raws) };
  }, [pk, seed, shares]);

  // The first catch: SprayCatch plays the notes, and only shows an amount once this returns a share.
  const catchIt = useCallback(async (): Promise<CatchResult> => {
    try {
      const r = await lookupNext();
      if (r.status !== 'ok') return { ok: false, status: r.status };
      shown.current = r.share.ngn;
      return { ok: true, ngn: r.share.ngn, big: r.big, pool: r.pool };
    } catch {
      return { ok: false, status: 'filling' };
    }
  }, [lookupNext]);

  // After a lost race (ClaimFlow's onEmpty): no dance, straight to the next share.
  const findNext = useCallback(async () => {
    setStep('finding');
    try {
      const r = await lookupNext();
      if (r.status !== 'ok') { setStep(r.status); return; }
      const was = shown.current;
      shown.current = r.share.ngn;
      setStep(was !== undefined && formatNaira(was) !== formatNaira(r.share.ngn) ? 'again' : 'claim');
    } catch {
      setStep('filling');
    }
  }, [lookupNext]);

  const onEmpty = useCallback(() => {
    if (share) tried.current.add(share.index);
    void findNext();
  }, [share, findNext]);

  const planner = useCallback(async (req: ClaimPlanRequest) => {
    if (!share) throw new Error('no share');
    return sprayClaim({ ...req, envelope: pk, index: share.index, sharePubkey: share.pubkey, name: cleanName(name) });
  }, [pk, share, name]);

  // Only a confirmed claim uses up this phone's one share.
  const onClaimed = useCallback(() => {
    if (!share) return;
    markCaught(pk, share.index);
    forgetSeed(pk);
  }, [pk, share]);

  const wrap = (children: React.ReactNode) => (
    <Screen>
      <a href="/" aria-label="Dash home" className="self-start"><Wordmark><span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">Spray</span></Wordmark></a>
      {children}
    </Screen>
  );

  const homeLink = <BottomActions><LinkButton variant="ghost" href="/">What is Dash?</LinkButton></BottomActions>;
  // Late or returning guests: no dead end. Throw a Spray of your own, or see the pretend party.
  const partyLinks = (retry?: React.ReactNode) => (
    <BottomActions>
      {retry}
      <LinkButton variant={retry ? 'ghost' : 'primary'} href="/spray">Spray at your own party</LinkButton>
      <LinkButton variant="ghost" href="/spray?demo=1&guest=1">See how it works</LinkButton>
    </BottomActions>
  );

  switch (step) {
    case 'loading':
    case 'finding':
      return wrap(<div className="flex flex-1 flex-col items-center justify-center gap-3" aria-live="polite"><Skeleton className="h-12 w-48" /><p className="text-sm text-muted-foreground">{step === 'finding' ? 'Catching a share' : 'Opening'}</p></div>);
    case 'bad':
      return wrap(<>
        <div className="flex flex-1 flex-col justify-center text-center"><h1 className="title">This link is missing a piece</h1><p className="mt-2 text-muted-foreground">Some of the link got cut off. Ask the host to send it again, or scan the code on the party screen if you&apos;re there.</p></div>
        {homeLink}
      </>);
    case 'mismatch':
      return wrap(<>
        <div className="flex flex-1 flex-col justify-center text-center"><h1 className="title">This link doesn&apos;t match the party</h1><p className="mt-2 text-muted-foreground">It may have been changed on the way. Ask the host to send the link again. Nothing was taken.</p></div>
        {homeLink}
      </>);
    case 'already':
      return wrap(<>
        <h1 className="title mt-6">You caught one already</h1>
        <p className="mt-2 text-muted-foreground">One share per phone, so everyone gets a turn.</p>
        <LiveGuestBoard pk={pk} shares={shares} seed={seed} youIndex={caughtHere(pk)} />
        {partyLinks()}
      </>);
    case 'filling':
      return wrap(<>
        <div className="flex flex-1 flex-col justify-center text-center"><h1 className="title">The envelope is still filling</h1><p className="mt-2 text-muted-foreground">Give it a few seconds.</p></div>
        <BottomActions><Button onClick={() => setStep('air')}>Try again</Button></BottomActions>
      </>);
    case 'gone':
    {
      // Shares can still be waiting when she lost a race to every one she tried: then she is told so, and can try again.
      const g = goneTitle(leftRaw);
      return wrap(<>
        <h1 className="title mt-6">{g.title}</h1>
        <p className="mt-2 text-muted-foreground">{g.line}</p>
        <LiveGuestBoard pk={pk} shares={shares} seed={seed} initial={goneBoard} onLeft={setLeftRaw} />
        {partyLinks(g.retry ? <Button onClick={() => { tried.current.clear(); void findNext(); }}>Try again</Button> : null)}
      </>);
    }
    case 'name':
      return wrap(<>
        <h1 className="title mt-6">{message ?? `${host} is spraying`}</h1>
        <p className="mt-2 text-muted-foreground">{host} is spraying {formatNaira(ngn ?? null)}. First come, first served.</p>
        <Caption className="mt-1"><CgCredit /></Caption>
        <form className="mt-6 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (cleanName(name)) { setGuestName(cleanName(name)); setStep('air'); } }}>
          <Field label="Your name (on the party screen)" htmlFor="guest-name">
            <input id="guest-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={SPRAY_NAME_MAX} autoComplete="given-name" placeholder="Amaka" />
          </Field>
          <Caption>Your name shows on the party screen and is saved with the payment, where anyone can see it.</Caption>
          <Note>Anyone with this link can catch a share, like cash thrown at a party.</Note>
          <BottomActions><Button type="submit" disabled={!cleanName(name)}>Catch a share</Button></BottomActions>
        </form>
      </>);
    case 'air':
      return wrap(<SprayCatch catchIt={catchIt} onMiss={(st) => setStep(st)} onCollect={() => setStep('claim')} message={message} host={host} />);
    case 'again':
      return wrap(<>
        <div className="flex flex-1 flex-col justify-center text-center">
          <h1 className="title">Someone collected that one first</h1>
          <p className="mt-2 text-lg">You caught another: <span className="font-bold text-gold">{formatNaira(share?.ngn ?? null)}</span></p>
        </div>
        <BottomActions><Button onClick={() => setStep('claim')}>Collect my {formatNaira(share?.ngn ?? null)}</Button></BottomActions>
      </>);
    case 'claim':
      return share && seed ? (
        <ClaimFlow key={share.index} mode="real" giftPubkey={share.pubkey} seed={shareSeed(seed, share.index)} from={host}
          message={message} ngnHint={share.ngn ?? undefined} planner={planner} onEmpty={onEmpty} onClaimed={onClaimed} pageLink={pageLink} />
      ) : null;
  }
}
