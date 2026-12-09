'use client';
// The receiver's flow. mode "real" = /g/[pk] (gift key from the #fragment); mode "demo" = /demo (stand_in simulation, no money).
// Unwrap → Choose → (Refused) → Where → (Save first) → Promise → Working → Receipt → Thank you.
// Demo: Unwrap → Choose → Promise → simulated result → Where → (Save first) → Receipt → Thank you, all marked demo.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keypair } from '@solana/web3.js';
import bs58 from 'bs58';
import type { Pick } from '@/lib/types';
import type { BadgeResponse, ClaimPlanRequest, ClaimPlanResponse, GiftHistory } from '@/lib/api-contract';
import { ApiError, claimPlan, claimSubmit, getBadge, getGift, getQuotes, rawToUi } from '@/lib/client/api';
import { decodeFragment, forgetLinkSeed, fullLinkWithSeed, keypairFromSeed, newSeed, pinKeypairAsync, recallLinkSeed, rememberLinkSeed } from '@/lib/client/gift';
import { keptLink as buildKeptLink } from '@/lib/client/links';
import { ALL_PICKS, findPick, words } from '@/lib/client/picks';
import { findKept, listKept, upsertKept } from '@/lib/client/storage';
import { forgetPending, mayHaveLanded, receiptFrom, recallPending, rememberPending, signatureOf, StillLandingError, waitForLanding, type PendingClaim } from '@/lib/client/pending-claim';
import { signWithKey } from '@/lib/client/tx';
import { useMarket } from '@/lib/client/useMarket';
import { rateParts } from '@/lib/client/format';
import { senderName } from '@/lib/client/sender';
import { freshEnough, PLAN_WAIT_LONG_MS, PLAN_WAIT_SOFT_MS, planningWords as planWords } from '@/lib/client/plan-wait';
import { SHOWCASE_GIFT_PUBKEY, SIM_STANDIN_WALLET } from '@/lib/solana/constants';
import { Screen, Skeleton } from '@/components/ui';
import { Unwrap } from './Unwrap';
import { Choose, Refused } from './Choose';
import { BANK_LABEL } from './BankPayout';
import { PhantomConnect, SaveFirst, Where, type WhereKind } from './Where';
import { BadLink, PinEntry, DemoBanner, DemoResult, GiftEmpty, NothingMoved, Opened, PriceMovedSheet, PromiseScreen, Receipt, ThankYou, Working, expiresAtMs } from './Screens';

type Step =
  | 'loading' | 'badlink' | 'pin' | 'opened' | 'unwrap' | 'choose' | 'refused' | 'where' | 'phantom' | 'save'
  | 'planning' | 'promise' | 'working' | 'receipt' | 'thanks' | 'error' | 'demo-result';

/** Demo gift size when no showcase gift is configured: about ₦20,000 at ₦1,355.63 per $1. */
const DEMO_USDC_RAW = '14750000';

/** Said when the swap for a coin needs more work than one Solana transaction allows. */
const COMPUTE_WORDS = 'The swap for this coin needed too many steps to finish this time. Try again, or pick something else.';

function errorWords(e: unknown): { code?: string; text: string } {
  const msg = e instanceof Error ? e.message : String(e);
  // BAD_ADDRESS (lib/solana/address.ts): the server's own words already say what to do.
  if (/can't take your gift/.test(msg)) return { code: 'BAD_ADDRESS', text: msg };
  // Spray (app/api/spray/claim): the share is still funded but can't pay for this coin. The server's words say what to do.
  if (/costs more to deliver|could not pay to deliver/.test(msg)) return { code: 'COST', text: msg };
  if (/PRICE_MOVED|0x1771|6001/i.test(msg)) return { code: 'PRICE_MOVED', text: 'The price moved before it landed, so we stopped it.' };
  if (/EMPTY_GIFT|already|claimed/i.test(msg)) return { code: 'EMPTY_GIFT', text: 'This gift was opened somewhere else.' };
  if (/COMPUTE|more compute|out of compute/.test(msg)) return { code: 'COMPUTE', text: COMPUTE_WORDS };
  if (/PRICE_STALE|prices are catching up/i.test(msg)) return { code: 'PRICE_STALE', text: 'CoinGecko prices are catching up. Try again in a minute.' };
  if (e instanceof ApiError && e.status >= 500) return { text: 'Our server had a problem. Try again in a minute.' };
  if (/fetch|network/i.test(msg)) return { text: 'Your internet dropped for a moment. Try again.' };
  return { text: 'Something got in the way. You can try again now.' };
}

export function ClaimFlow({ mode, giftPubkey: pathPubkey, from: fromProp = 'Victor', message, ngnHint, seed: seedProp, planner, onEmpty, onClaimed, pageLink, pinLocked = false, demoNgn = 20_000, onDemoDone }: {
  mode: 'real' | 'demo'; giftPubkey?: string; from?: string; message?: string; ngnHint?: number;
  /** Demo only: the gift's size in naira (the Spray demo guest passes the share they caught). */
  demoNgn?: number;
  /** Demo only: the simulated claim ran (the Spray demo guest then shows on the demo party screen). */
  onDemoDone?: () => void;
  /** Spray: called once the claim confirms (the one-share-per-phone mark goes on only then). */
  onClaimed?: (signature: string) => void;
  /** Spray: the full page link with the envelope seed (the address bar has dropped it), for "open in Phantom". */
  pageLink?: string;
  /** The link has `p=1`: the gift key is pinKeypair(seed, PIN), so ask for the PIN before deriving it. */
  pinLocked?: boolean;
  /** Spray: the share's seed, derived by the caller (the page's #fragment holds the envelope seed instead). */
  seed?: Uint8Array;
  /** Spray: plan through /api/spray/claim (adds the guest's name memo). Defaults to /api/claim/plan. */
  planner?: (req: ClaimPlanRequest) => Promise<ClaimPlanResponse>;
  /** Spray: called instead of the "already opened" screen when this key turns out empty (lost race → next share). */
  onEmpty?: () => void;
}) {
  const demo = mode === 'demo';
  // No f= on the link (or the page's "Someone" stand-in): "your friend", never "Someone".
  const from = senderName(fromProp);
  const [emptyWhy, setEmptyWhy] = useState<GiftHistory | undefined>();
  const market = useMarket();
  const [step, setStep] = useState<Step>('loading');
  const [giftKey, setGiftKey] = useState<Keypair | null>(null);
  const [giftLinkFull, setGiftLinkFull] = useState('');
  const [usdcRaw, setUsdcRaw] = useState<string | null>(null);
  const [customPicks, setCustomPicks] = useState<Pick[]>([]);
  const [pick, setPick] = useState<Pick | null>(null);
  const [badges, setBadges] = useState<Record<string, BadgeResponse | null>>({});
  const [refused, setRefused] = useState<{ name?: string; badge: BadgeResponse } | null>(null);
  const [pasteBusy, setPasteBusy] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [where, setWhere] = useState<WhereKind>('link');
  const [bankAddr, setBankAddr] = useState('');
  const [exchange, setExchange] = useState('Yellow Card');
  const [phantomKey, setPhantomKey] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{ seed: Uint8Array; kp: Keypair } | null>(null);
  const [saved, setSaved] = useState(false);
  const [plan, setPlan] = useState<{ p: ClaimPlanResponse; until: number } | null>(null);
  const [moved, setMoved] = useState<{ wasNgn: number | null; nowNgn: number | null } | null>(null);
  const [replanning, setReplanning] = useState(false);
  const [workStep, setWorkStep] = useState<0 | 1 | 2>(0);
  const [result, setResult] = useState<{ signature?: string; receivedUi: number; receivedNgn: number; floorNgn: number; floorUi?: number; priceTs: number } | null>(null);
  const [err, setErr] = useState<string | undefined>();
  const [addrError, setAddrError] = useState<string | null>(null);
  const [keptHref, setKeptHref] = useState<string | undefined>();
  const submitting = useRef(false);
  const seedRef = useRef<{ seed: Uint8Array; full: string } | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const giftPubkey = demo ? (SHOWCASE_GIFT_PUBKEY || SIM_STANDIN_WALLET) : pathPubkey ?? '';
  // /g only (Spray keeps its own envelope seed): the seed survives a reload in this tab's sessionStorage.
  const ownsSeed = !demo && !seedProp && !!pathPubkey;
  const keepSeed = () => { if (ownsSeed && seedRef.current) rememberLinkSeed('gift', pathPubkey!, seedRef.current.seed); };
  const dropSeed = () => { if (ownsSeed) forgetLinkSeed('gift', pathPubkey!); };
  // Empty key: first, did our own claim from this tab land (a slow reply, a reload)? Then it's the receipt, not "opened".
  const gone = (why?: GiftHistory) => {
    const snap = demo ? null : recallPending(giftPubkey);
    if (snap) { void resumePending(snap, () => goneNow(why)); return; }
    goneNow(why);
  };
  // Empty key: say why if the chain can tell (never funded / taken back / opened). Without a reason, ask once.
  const goneNow = (why?: GiftHistory) => {
    dropSeed();
    if (onEmpty) { onEmpty(); return; }
    setEmptyWhy(why);
    setStep('opened');
    if (!why && giftPubkey) getGift(giftPubkey).then((g) => { if (g.history) setEmptyWhy(g.history); }).catch(() => undefined);
  };

  // Read the gift on chain once the key is known.
  const openGift = async (kp: Keypair, isLive: () => boolean = () => true) => {
    setGiftKey(kp);
    const mine = listKept().find((k) => k.fromGift === pathPubkey);
    if (mine) setKeptHref(mine.link);
    try {
      const g = await getGift(kp.publicKey.toBase58());
      if (!isLive()) return;
      if (g.claimed || g.usdcRaw === '0') { gone(g.history); return; }
      setUsdcRaw(g.usdcRaw);
      setStep('unwrap');
    } catch (e) {
      if (!isLive()) return;
      setErr(errorWords(e).text);
      setStep('error');
    }
  };

  // PIN-locked link: a wrong PIN derives another (empty) key, so the path pubkey tells us right away.
  const onPin = async (pin: string) => {
    if (!seedRef.current || pinBusy) return;
    setPinBusy(true); setPinError(null);
    try {
      const kp = await pinKeypairAsync(seedRef.current.seed, pin);
      if (kp.publicKey.toBase58() !== pathPubkey) { setPinError("That PIN doesn't open this gift. Check it with the sender and try again."); return; }
      keepSeed(); // the seed only: the PIN is asked again after a reload
      setStep('loading');
      await openGift(kp);
    } catch {
      setPinError('The PIN is 4 numbers.');
    } finally {
      setPinBusy(false);
    }
  };

  // ---- 1. Read the seed from the fragment, drop it from the address bar, read the gift on chain. ----
  useEffect(() => {
    let live = true;
    (async () => {
      if (demo) {
        if (SHOWCASE_GIFT_PUBKEY) {
          try { const g = await getGift(SHOWCASE_GIFT_PUBKEY); if (live) setUsdcRaw(g.usdcRaw !== '0' ? g.usdcRaw : DEMO_USDC_RAW); }
          catch { if (live) setUsdcRaw(DEMO_USDC_RAW); }
        } else setUsdcRaw(DEMO_USDC_RAW);
        if (live) setStep('unwrap');
        return;
      }
      if (!seedRef.current && seedProp) seedRef.current = { seed: seedProp, full: pageLink || window.location.href };
      if (!seedRef.current) {
        const s = decodeFragment(window.location.hash);
        if (s) seedRef.current = { seed: s, full: window.location.href };
        else if (pathPubkey) {
          // Reloaded after the fragment was dropped (e.g. mobile Phantom bounced the tab): this tab's copy.
          const r = recallLinkSeed('gift', pathPubkey);
          if (r) seedRef.current = { seed: r, full: fullLinkWithSeed(r) };
        }
      }
      // Drop the secret from the address bar (and from history) as soon as we have it in memory.
      if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
      if (!seedRef.current) { setStep('badlink'); return; }
      const { seed, full } = seedRef.current;
      setGiftLinkFull(full);
      if (pinLocked && !giftKey) { setStep('pin'); return; }
      const kp = giftKey ?? keypairFromSeed(seed);
      if (kp.publicKey.toBase58() !== pathPubkey) { setStep('badlink'); return; }
      keepSeed();
      await openGift(kp, () => live);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, pathPubkey, loadKey]);

  const giftUsd = usdcRaw ? rawToUi(usdcRaw, 6) : null;
  const ref = market.rates?.referenceNgnPerUsd;
  // Demo without a showcase gift: size it to exactly demoNgn (₦20,000 unless a Spray demo share) at today's CoinGecko reference rate.
  useEffect(() => {
    if (demo && !SHOWCASE_GIFT_PUBKEY && ref) setUsdcRaw(String(Math.round((demoNgn / ref) * 1e6)));
  }, [demo, ref, demoNgn]);
  const giftNgn = giftUsd != null && ref ? giftUsd * ref : (ngnHint ?? null);
  const streetNgn = giftUsd != null && market.rates?.streetNgnPerUsd ? giftUsd * market.rates.streetNgnPerUsd : null;
  const picks = useMemo(() => [...ALL_PICKS, ...customPicks], [customPicks]);

  // ---- Badge for the picked card ----
  const loadBadge = useCallback(async (mint: string) => {
    if (badges[mint] !== undefined) return;
    setBadges((b) => ({ ...b, [mint]: null }));
    try { const r = await getBadge(mint); setBadges((b) => ({ ...b, [mint]: r })); }
    catch { setBadges((b) => { const n = { ...b }; delete n[mint]; return n; }); }
  }, [badges]);

  const select = (p: Pick) => { setPick(p); void loadBadge(p.mint); };

  // ---- Paste any token ----
  const onPaste = async (mint: string) => {
    setPasteBusy(true); setPasteError(null);
    try {
      const known = findPick(mint);
      if (known) { select(known); return; }
      const b = await getBadge(mint);
      setBadges((x) => ({ ...x, [mint]: b }));
      const name = b.pick?.label;
      if (b.verdict === 'refused') { setRefused({ name, badge: b }); setStep('refused'); return; }
      // The badge only clears a pasted coin once it has read the mint (real decimals), so no pick = no card.
      const p = b.pick;
      if (!p) { setPasteError("We couldn't check that coin right now. Try again, or pick one above."); return; }
      setCustomPicks((c) => (c.some((x) => x.mint === mint) ? c : [...c, p]));
      try { const q = await getQuotes([p.id]); q.quotes.forEach(market.addQuote); } catch { /* card shows -- */ }
      setPick(p);
    } catch {
      setPasteError("We couldn't check that coin right now. Try again, or pick one above.");
    } finally {
      setPasteBusy(false);
    }
  };

  // ---- Receiver for the plan ----
  const receiver = (): string | null => {
    if (demo) return (newKey?.kp ?? Keypair.generate()).publicKey.toBase58();
    if (where === 'link') return newKey?.kp.publicKey.toBase58() ?? null;
    if (where === 'phantom') return phantomKey;
    return bankAddr.trim() || null;
  };
  const planPick = (): Pick | null => (where === 'bank' && !demo ? findPick('usdc')! : pick);

  /** The new plan, or null when there is nothing to plan or the gift turned out empty. */
  const makePlan = async (): Promise<ClaimPlanResponse | null> => {
    const p = planPick();
    const to = receiver();
    if (!p || !to || !usdcRaw) return null;
    const early = demo ? await takeDemoPrefetch(p.id) : null;
    const r = early?.r ?? await (planner ?? claimPlan)({ giftPubkey, receiver: to, pickId: p.id, usdcRaw, simulate: true, ...(demo ? { stand_in: true } : {}) });
    setPlan({ p: r, until: early?.until ?? expiresAtMs(r, Date.now()) });
    if (r.sim && !r.sim.ok && r.sim.code === 'PRICE_MOVED' && !demo) {
      setMoved({ wasNgn: plan ? unitNgn(plan.p) : null, nowNgn: unitNgn(r) });
    }
    if (r.sim && !r.sim.ok && r.sim.code === 'EMPTY_GIFT' && !demo) { gone(); return null; }
    return r;
  };

  const toPromise = async () => {
    setStep('planning'); setErr(undefined);
    try { if (await makePlan()) setStep('promise'); }
    catch (e) {
      const w = errorWords(e);
      if (w.code === 'EMPTY_GIFT' && onEmpty) { gone(); return; }
      // A pasted token account or program address: back to the address box with the reason, nothing moved.
      if (w.code === 'BAD_ADDRESS' && where === 'bank' && exchange !== BANK_LABEL) { setAddrError(w.text); setStep('where'); return; }
      setErr(w.text); setStep('error');
    }
  };

  // ---- Demo: plan the tapped pick while Choose is open ----
  // A swap plan takes about 5-13 s. Started when a card is tapped, it is usually ready by the time "Demo: get it as …"
  // is pressed. Demo only: no money and any receiver will do, so nothing about a real gift is planned early.
  const demoPrefetch = useRef<{ key: string; plan: Promise<{ r: ClaimPlanResponse; until: number } | null> } | null>(null);
  useEffect(() => {
    if (!demo || step !== 'choose' || !pick || !usdcRaw) return;
    const key = `${pick.id}|${usdcRaw}`;
    if (demoPrefetch.current?.key === key) return;
    // A short pause, so tapping through several cards plans only the one left selected.
    const t = setTimeout(() => {
      const plan = (planner ?? claimPlan)({ giftPubkey, receiver: Keypair.generate().publicKey.toBase58(), pickId: pick.id, usdcRaw, simulate: true, stand_in: true })
        .then((r) => ({ r, until: expiresAtMs(r, Date.now()) }))
        .catch(() => null); // the tap plans again and shows any error then
      demoPrefetch.current = { key, plan };
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, step, pick?.id, usdcRaw]);

  /** The early demo plan for this pick, once, if it still has enough of its price hold left to read. */
  const takeDemoPrefetch = async (pickId: string) => {
    const pre = demoPrefetch.current;
    demoPrefetch.current = null; // used once: "see the new price" and "try another" always plan afresh
    if (!pre || pre.key !== `${pickId}|${usdcRaw}`) return null;
    const got = await pre.plan;
    return got && freshEnough(got.until, Date.now()) ? got : null;
  };

  // ---- Choose → Where (real) / Promise (demo) ----
  const afterChoose = () => {
    if (!pick) return;
    if (demo) { setNewKey({ seed: newSeed(), kp: Keypair.generate() }); void toPromise(); return; }
    setStep('where');
  };

  const afterWhere = () => {
    if (demo) { setSaved(false); setStep(where === 'link' ? 'save' : 'receipt'); return; }
    if (where === 'link') {
      if (!newKey) { const seed = newSeed(); setNewKey({ seed, kp: keypairFromSeed(seed) }); }
      setStep('save');
    } else if (where === 'phantom') {
      if (phantomKey) void toPromise(); else setStep('phantom');
    } else void toPromise();
  };

  const keptLinkStr = newKey && !demo ? buildKeptLink(newKey.kp.publicKey.toBase58(), newKey.seed, { from, pick: pick?.id }) : undefined;

  const onSaved = () => {
    if (demo) { setSaved(true); return; }
    if (!newKey || !keptLinkStr || !pick) return;
    setSaved(true);
    upsertKept({
      pubkey: newKey.kp.publicKey.toBase58(), seed: bs58.encode(newKey.seed), link: keptLinkStr, pickId: pick.id, from,
      fromGift: giftPubkey, claimedAt: Date.now(), saved: true,
    });
  };

  // ---- Price moved ----
  const unitNgn = (p: ClaimPlanResponse) => (p.expectedOutUi > 0 ? p.expectedNgn / p.expectedOutUi : null);
  const onExpired = useCallback(() => {
    setMoved((m) => m ?? { wasNgn: plan ? unitNgn(plan.p) : null, nowNgn: null });
    const p = planPick();
    if (p) getQuotes([p.id]).then((q) => {
      const now = q.quotes[0]?.priceNgn ?? null;
      setMoved((m) => (m ? { ...m, nowNgn: now } : m));
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  const refreshPlan = async () => {
    setReplanning(true);
    try { if (await makePlan()) { setMoved(null); setStep('promise'); } }
    catch (e) { setMoved(null); setErr(errorWords(e).text); setStep('error'); }
    finally { setReplanning(false); }
  };

  // ---- Confirm: sign with the gift key in the browser, relay ----
  const confirm = async () => {
    if (!plan || submitting.current) return;
    if (demo) { setStep('demo-result'); onDemoDone?.(); return; }
    if (!giftKey) return;
    if (plan.p.sim && !plan.p.sim.ok) {
      // Only a moved price gets the "price moved" sheet. Anything else: plan once more, then say nothing moved.
      if (plan.p.sim.code === 'PRICE_MOVED') { onExpired(); return; }
      setStep('planning'); setErr(undefined);
      try {
        const r = await makePlan();
        if (!r) return;
        if (r.sim && !r.sim.ok && r.sim.code !== 'PRICE_MOVED') {
          setErr(r.sim.code === 'COMPUTE' ? COMPUTE_WORDS : undefined); setStep('error');
        } else setStep('promise');
      } catch (e) { setErr(errorWords(e).text); setStep('error'); }
      return;
    }
    submitting.current = true;
    setStep('working'); setWorkStep(0);
    const chosen = planPick()!;
    try {
      const signed = signWithKey(plan.p.txBase64, giftKey);
      // The signature is known before sending: whatever happens to the reply, we can ask the chain about this claim.
      const snap: PendingClaim = {
        signature: signatureOf(signed), lastValidBlockHeight: plan.p.lastValidBlockHeight, pickId: pick?.id ?? chosen.id, where, exchange,
        floorNgn: plan.p.floorNgn, floorUi: plan.p.floorUi, priceTs: plan.p.priceTs, expectedOutRaw: plan.p.expectedOutRaw, expectedOutUi: plan.p.expectedOutUi, expectedNgn: plan.p.expectedNgn,
      };
      rememberPending(giftPubkey, snap);
      setWorkStep(1);
      let r: { signature: string; receivedRaw?: string };
      try { r = await claimSubmit({ signedTxBase64: signed, lastValidBlockHeight: plan.p.lastValidBlockHeight }); }
      catch (e) {
        if (!mayHaveLanded(e)) throw e; // a clear refusal: nothing was sent
        r = await waitForLanding(snap);
      }
      setWorkStep(2);
      landed(snap, r, chosen);
      setTimeout(() => setStep('receipt'), 500);
    } catch (e) {
      if (e instanceof StillLandingError) { setErr(undefined); setStep('error'); return; } // the pending claim stays: "on its way"
      forgetPending(giftPubkey);
      const w = errorWords(e);
      if (w.code === 'PRICE_MOVED') { setStep('promise'); onExpired(); }
      else if (w.code === 'EMPTY_GIFT') gone();
      else { setErr(w.text); setStep('error'); }
    } finally {
      submitting.current = false;
    }
  };

  /** The claim landed: the receipt, from the chain's numbers when we have them, else the plan's. */
  const landed = (snap: PendingClaim, r: { signature: string; receivedRaw?: string }, p: Pick) => {
    dropSeed();
    forgetPending(giftPubkey);
    onClaimed?.(r.signature);
    const { receivedUi, receivedNgn } = receiptFrom(snap, r.receivedRaw, p.decimals);
    setResult({ signature: r.signature, receivedUi, receivedNgn, floorNgn: snap.floorNgn, floorUi: snap.floorUi, priceTs: snap.priceTs });
    if (snap.where === 'link') {
      const k = newKey ? findKept(newKey.kp.publicKey.toBase58()) : listKept().find((x) => x.fromGift === giftPubkey);
      if (k) upsertKept({ ...k, ngnAtClaim: receivedNgn, qtyUi: receivedUi, pickId: p.id });
      // After a reload the new key is gone from memory: the receipt offers the saved link instead.
      if (k && !newKey) setKeptHref(k.link);
    }
  };

  /** A claim this tab sent whose ending we didn't see: ask the chain. Landed → receipt; anything else → otherwise(). */
  const resumePending = async (snap: PendingClaim, otherwise: (e: unknown) => void) => {
    if (submitting.current) return;
    const chosen = pick?.id === snap.pickId ? pick : findPick(snap.pickId) ?? customPicks.find((c) => c.id === snap.pickId) ?? null;
    if (!chosen) { forgetPending(giftPubkey); otherwise(undefined); return; }
    submitting.current = true;
    setPick(chosen); setWhere(snap.where); setExchange(snap.exchange);
    setStep('working'); setWorkStep(1);
    try {
      const r = await waitForLanding(snap);
      setWorkStep(2);
      landed(snap, r, snap.where === 'bank' ? findPick('usdc')! : chosen);
      setTimeout(() => setStep('receipt'), 500);
    } catch (e) {
      if (e instanceof StillLandingError) { setErr(undefined); setStep('error'); return; }
      forgetPending(giftPubkey);
      otherwise(e);
    } finally {
      submitting.current = false;
    }
  };

  useEffect(() => {
    if (step === 'phantom' && phantomKey) void toPromise();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, phantomKey]);

  // Planning takes about 5-13 s, longer on a slow line: say more the longer it runs, so a silent screen doesn't read
  // as stuck. The "can take a while" line waits until well past a normal wait.
  const [planWait, setPlanWait] = useState<0 | 1 | 2>(0);
  useEffect(() => {
    setPlanWait(0);
    if (step !== 'planning') return;
    const a = setTimeout(() => setPlanWait(1), PLAN_WAIT_SOFT_MS);
    const b = setTimeout(() => setPlanWait(2), PLAN_WAIT_LONG_MS);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [step]);

  // ---- Render ----
  const banner = demo ? <DemoBanner /> : undefined;
  const p = planPick();
  // Digital dollars in naira, one source on the Promise screen and the Receipt: CoinGecko's USDC price times the
  // CoinGecko reference naira rate (the quote's priceNgn). That is the price the server sets the dollars promise
  // (floorNgn) and "You get about" at, and what a real receipt shows, so the demo cash-out receipt uses it too, not
  // giftUsd × reference rate (an even ₦20,000 that skips USDC's own price and disagrees with the Promise screen).
  // Display only: the naira rate source itself is unchanged.
  const usdcNgnEach = p?.id === 'usdc' && plan && plan.p.expectedOutUi > 0
    ? plan.p.expectedNgn / plan.p.expectedOutUi
    : market.quotes.usdc?.priceNgn ?? null;
  const bankDemoNgn = giftUsd != null && usdcNgnEach ? giftUsd * usdcNgnEach : giftNgn;
  const planningWords = planWords(planWait, p ? { id: p.id, name: words(p).receipt } : null);

  switch (step) {
    case 'loading':
    case 'planning':
      return (
        <Screen>
          {banner}
          <div className="flex flex-1 flex-col items-center justify-center gap-3" aria-live="polite">
            <Skeleton className="h-12 w-48" /><Skeleton className="w-32" />
            <p className="max-w-[300px] text-center text-sm text-muted-foreground">{step === 'planning' ? planningWords : 'Opening your gift'}</p>
          </div>
        </Screen>
      );
    case 'badlink': return <BadLink from={from} />;
    case 'pin': return <PinEntry from={from} busy={pinBusy} error={pinError} onSubmit={(pin) => void onPin(pin)} />;
    case 'opened':
      // This phone opened it, or the chain shows a claim: the "already opened" screen. Otherwise never funded /
      // taken back / unknown (neutral): none of those suggest someone else took it.
      return keptHref || emptyWhy === 'opened' ? <Opened from={from} keptHref={keptHref} /> : <GiftEmpty from={from} why={emptyWhy} />;
    case 'unwrap': return <Unwrap from={from} message={message} ngn={giftNgn} credit={rateParts(market.rates)} onNext={() => setStep('choose')} banner={banner} />;
    case 'choose':
      return (
        <Choose from={from} giftNgn={giftNgn} giftUsd={giftUsd} picks={picks} quotes={market.quotes} selectedId={pick?.id ?? null}
          onSelect={select} badges={badges} onNext={afterChoose} onPaste={onPaste} pasteBusy={pasteBusy} pasteError={pasteError}
          nextLabel={pick ? `${demo ? 'Demo: get' : 'Get'} it as ${words(pick).receipt}` : demo ? 'Next: see the promise' : 'Next: where to keep it'} banner={banner} />
      );
    case 'refused':
      return refused ? <Refused name={refused.name} badge={refused.badge} giftNgn={giftNgn} onBack={() => { setRefused(null); setStep('choose'); }} /> : null;
    case 'where':
      return (
        <Where pickName={pick ? words(pick).receipt : ''} dollars={pick?.id === 'usdc'} giftNgn={giftNgn} giftUsd={giftUsd} streetNgn={streetNgn} credit={rateParts(market.rates)} where={where} setWhere={setWhere}
          addrError={addrError} bankAddr={bankAddr} setBankAddr={(v) => { setAddrError(null); setBankAddr(v); }} exchange={exchange} setExchange={setExchange}
          onNext={afterWhere} onBack={() => setStep(demo ? 'demo-result' : 'choose')} phantomAvailable={!demo}
          demo={demo} banner={demo ? <DemoBanner label="Demo · where to keep it · no money moves" /> : undefined} />
      );
    case 'phantom':
      return <PhantomConnect pageLink={giftLinkFull} onBack={() => { setWhere('link'); setStep('where'); }} onKey={setPhantomKey} />;
    case 'save':
      if (demo) {
        return <SaveFirst demo link="In a real gift, your own private link shows here." saved={saved} onSave={onSaved} onNext={() => setStep('receipt')}
          onBack={() => setStep('where')} from={from} banner={<DemoBanner label="Demo · save first · no money moves" />} />;
      }
      return keptLinkStr ? <SaveFirst link={keptLinkStr} saved={saved} onSave={onSaved} onNext={() => void toPromise()} onBack={() => setStep('where')} from={from} /> : null;
    case 'promise':
      return plan && p ? (
        <>
          <PromiseScreen from={from} giftNgn={giftNgn} pick={p} plan={plan.p} until={plan.until} keptIn={demo ? 'link' : where} exchange={exchange}
            credit={[{ source: market.quotes[p.id]?.priceSource ?? plan.p.priceSource, ts: plan.p.priceTs }, ...rateParts(market.rates)]}
            onConfirm={() => void confirm()} onExpired={onExpired} onBack={() => setStep(demo ? 'choose' : 'where')} demo={demo} busy={!!moved} />
          {moved ? (
            <PriceMovedSheet pick={p} wasNgn={moved.wasNgn} nowNgn={moved.nowNgn} floorNgn={null} busy={replanning}
              onRefresh={() => void refreshPlan()} onPickOther={() => { setMoved(null); setPlan(null); setStep('choose'); }} />
          ) : null}
        </>
      ) : null;
    case 'working': return p ? <Working pick={p} step={workStep} /> : null;
    case 'receipt':
      if (demo) {
        if (!p || !plan) return null;
        // Cash out turns the gift into dollars (Where says so), so the demo receipt shows the gift's dollars, and its
        // promise is the full gift (no swap), as the real cash-out plan for digital dollars would assert.
        const bank = where === 'bank';
        const rp = bank ? findPick('usdc')! : p;
        return (
          <Receipt demo pick={rp} receivedNgn={bank ? bankDemoNgn ?? plan.p.expectedNgn : plan.p.expectedNgn} receivedUi={bank ? giftUsd ?? 0 : plan.p.expectedOutUi}
            floorNgn={bank ? bankDemoNgn ?? plan.p.floorNgn : plan.p.floorNgn} floorUi={bank ? giftUsd ?? undefined : plan.p.floorUi} priceTs={plan.p.priceTs} keptIn={where} exchange={exchange} from={from} onNext={() => setStep('thanks')} />
        );
      }
      return p && result ? (
        <Receipt pick={p} receivedNgn={result.receivedNgn} receivedUi={result.receivedUi} floorNgn={result.floorNgn} floorUi={result.floorUi} priceTs={result.priceTs}
          keptIn={where} exchange={exchange} signature={result.signature} keptLink={keptLinkStr ?? keptHref} from={from} onNext={() => setStep('thanks')} />
      ) : null;
    case 'thanks':
      if (demo) return p && plan ? <ThankYou demo from={from} receivedNgn={where === 'bank' ? bankDemoNgn ?? plan.p.expectedNgn : plan.p.expectedNgn} pick={where === 'bank' ? findPick('usdc')! : p} /> : null;
      return p && result ? <ThankYou from={from} receivedNgn={result.receivedNgn} pick={p} /> : null;
    case 'demo-result':
      return p && plan ? <DemoResult pick={p} plan={plan.p} giftPubkey={giftPubkey} usdcIn={giftUsd} onAnother={() => { setPlan(null); setStep('choose'); }} onContinue={() => setStep('where')}
        // The same pick and amount, with the floor 5% over the CoinGecko promise: the chain should refuse it.
        onShortFill={!planner && usdcRaw ? () => claimPlan({ receiver: Keypair.generate().publicKey.toBase58(), pickId: p.id, usdcRaw, simulate: true, stand_in: true, attack: 'short-fill' }) : undefined} /> : null;
    case 'error': {
      // A claim this tab sent may still land: never say "nothing moved" then. "Check again" asks the chain.
      const snap = demo ? null : recallPending(giftPubkey);
      if (snap) {
        return <NothingMoved title="Your gift is on its way" message="We sent it, but we can't see it arrive yet. Check again in a minute." retryLabel="Check again"
          onRetry={() => void resumePending(snap, (e) => { setErr(e ? errorWords(e).text : undefined); setStep('error'); })} />;
      }
      return <NothingMoved message={err} onRetry={() => { if (usdcRaw && pick) void toPromise(); else { setStep('loading'); setLoadKey((k) => k + 1); } }} onPickOther={() => { if (usdcRaw) setStep('choose'); else { setStep('loading'); setLoadKey((k) => k + 1); } }} />;
    }
  }
}
