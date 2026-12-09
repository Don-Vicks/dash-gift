'use client';
// A guest catching a Spray share (/s/<envelope>#<seed>): name → a random funded share (derived from the seed) → the normal
// claim flow from that share key, with the name in a memo for the party screen. A lost race (share emptied by someone
// else first) moves on to the next funded share. One share per device (soft limit, stored on this phone), marked only
// once a claim confirms, so a failed or expired quote never locks a guest out.
// The seed stays in memory and in this tab's sessionStorage, so "I already have Phantom" survives the wallet connect.
import bs58 from 'bs58';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BottomActions, Button, Caption, CgCredit, Field, LinkButton, Note, Screen, Skeleton, Wordmark, inputCls } from '@/components/ui';
import { ClaimFlow } from '@/components/claim/ClaimFlow';
import type { ClaimPlanRequest } from '@/lib/api-contract';
import { getSpray, sprayClaim } from '@/lib/client/api';
import { decodeFragment } from '@/lib/client/gift';
import { formatNaira } from '@/lib/client/format';
import { SPRAY_MAX_SHARES, SPRAY_NAME_MAX, caughtHere, cleanName, envelopeKeypair, forgetSeed, getGuestName, markCaught, nextFundedShare, pickFundedShare, recallSeed, rememberSeed, seedShares, setGuestName, sharePubkeys, shareSeed } from '@/lib/client/spray';

type Step = 'loading' | 'bad' | 'mismatch' | 'already' | 'name' | 'finding' | 'filling' | 'gone' | 'claim';

export function SprayGuest({ pk, host = 'Your host', message, ngn, shares = 10 }: { pk: string; host?: string; message?: string; ngn?: number; shares?: number }) {
  const [step, setStep] = useState<Step>('loading');
  const [seed, setSeed] = useState<Uint8Array | null>(null);
  const [pageLink, setPageLink] = useState('');
  const [name, setName] = useState('');
  const [share, setShare] = useState<{ index: number; pubkey: string; usdcRaw: string; ngn: number | null } | null>(null);
  const tried = useRef(new Set<number>());
  const seen = useRef(false);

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

  const findNext = useCallback(async () => {
    if (!seed) return;
    setStep('finding');
    try {
      const st = await getSpray(pk, shares);
      if (!st.found) { setStep('filling'); return; }
      // Only shares this seed derives: a stranger's tx naming the envelope can't send a guest to a key it can't open.
      const next = pickFundedShare(seedShares(sharePubkeys(seed, SPRAY_MAX_SHARES), st.shares), tried.current);
      // Funded shares left but none this seed opens: the link was changed on the way (a tampered seed derives other keys).
      if (!next) { setStep(nextFundedShare(st.shares, tried.current) ? 'mismatch' : 'gone'); return; }
      setShare({ index: next.index, pubkey: next.pubkey, usdcRaw: next.usdcRaw, ngn: st.ngnPerUsd ? (Number(next.usdcRaw) / 1e6) * st.ngnPerUsd : null });
      setStep('claim');
    } catch {
      setStep('filling');
    }
  }, [pk, seed, shares]);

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
      return wrap(<><div className="flex flex-1 flex-col justify-center text-center"><h1 className="title">You caught one already</h1><p className="mt-2 text-muted-foreground">One share per phone, so everyone gets a turn.</p></div>{homeLink}</>);
    case 'filling':
      return wrap(<>
        <div className="flex flex-1 flex-col justify-center text-center"><h1 className="title">The envelope is still filling</h1><p className="mt-2 text-muted-foreground">Give it a few seconds.</p></div>
        <BottomActions><Button onClick={() => void findNext()}>Try again</Button></BottomActions>
      </>);
    case 'gone':
      return wrap(<><div className="flex flex-1 flex-col justify-center text-center"><h1 className="title">All caught!</h1><p className="mt-2 text-muted-foreground">Every share has been caught. Next time, be quick.</p></div>{homeLink}</>);
    case 'name':
      return wrap(<>
        <h1 className="title mt-6">{message ?? `${host} is spraying`}</h1>
        <p className="mt-2 text-muted-foreground">{host} is spraying {formatNaira(ngn ?? null)}. First come, first served.</p>
        <Caption className="mt-1"><CgCredit /></Caption>
        <form className="mt-6 flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (cleanName(name)) { setGuestName(cleanName(name)); void findNext(); } }}>
          <Field label="Your name (on the party screen)" htmlFor="guest-name">
            <input id="guest-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={SPRAY_NAME_MAX} autoComplete="given-name" placeholder="Ada" />
          </Field>
          <Caption>Your name shows on the party screen and is saved with the payment, where anyone can see it.</Caption>
          <Note>Anyone with this link can catch a share, like cash thrown at a party.</Note>
          <BottomActions><Button type="submit" disabled={!cleanName(name)}>Catch a share</Button></BottomActions>
        </form>
      </>);
    case 'claim':
      return share && seed ? (
        <ClaimFlow key={share.index} mode="real" giftPubkey={share.pubkey} seed={shareSeed(seed, share.index)} from={host}
          message={message} ngnHint={share.ngn ?? undefined} planner={planner} onEmpty={onEmpty} onClaimed={onClaimed} pageLink={pageLink} />
      ) : null;
  }
}
