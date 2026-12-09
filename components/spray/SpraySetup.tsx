'use client';
// Spray setup: ₦ total, how many can catch, equal or lucky, message → one wallet approval funds every share.
// Seed made here; envelope = key from the seed, share i = key from sha256(seed ‖ i) (lib/solana/spray.ts).
import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import type { VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { BottomActions, Button, Caption, CgCredit, CheckIcon, Field, Note, Row, Screen, Skeleton, Wordmark, cx, inputCls } from '@/components/ui';
import { formatNaira, quoteParts, rateParts, shortAddr } from '@/lib/client/format';
import { claimSubmit, sprayBuild, usdToUsdcRaw } from '@/lib/client/api';
import { newSeed } from '@/lib/client/gift';
import { getSenderName, setSenderName } from '@/lib/client/storage';
import { SPRAY_MAX_SHARES, SPRAY_MIN_SHARE_NGN, envelopeKeypair, findSpray, sharePubkeys, sprayLink, upsertSpray, type MySpray } from '@/lib/client/spray';
import { bytesToB64, decodeTx } from '@/lib/client/tx';
import { useMarket } from '@/lib/client/useMarket';
import { SPRAY_SHARE_SOL_LAMPORTS } from '@/lib/solana/constants';
import { WalletGate } from '@/components/send/WalletGate';
import { SprayReady, type SprayReadyProps } from './SprayReady';
import { formatFunds, friendlySendError, fundsShortfall, readSenderFunds, solCost, solNeeded, type SenderFunds } from '@/components/send/funds';

/** Funding txs for n shares (5 fit in one 1,232-byte tx; see planFundingTxs). */
const fundingTxs = (n: number) => Math.ceil(n / 5);

export function SpraySetup() {
  const { publicKey, signAllTransactions, wallet, disconnect, connecting } = useWallet();
  const { connection } = useConnection();
  const market = useMarket(['sol']);
  const [total, setTotal] = useState(50_000);
  const [shares, setShares] = useState(10);
  const [split, setSplit] = useState<'equal' | 'lucky'>('lucky');
  const [message, setMessage] = useState('Happy 40th, Tolu!');
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState<null | 'building' | 'signing' | 'sending'>(null);
  const [err, setErr] = useState<string | null>(null);
  const [gate, setGate] = useState(false);
  const [errLink, setErrLink] = useState<string | null>(null);
  const [funds, setFunds] = useState<SenderFunds | null>(null);
  const [done, setDone] = useState<SprayReadyProps | null>(null);
  useEffect(() => { setHost(getSenderName()); }, []);
  // Back on /spray#ready=<envelope> (a reload, or the phone dropped this tab while WhatsApp was open): show the ready
  // screen again from this device's record, so the host never loses the links or the party screen that takes shares back.
  useEffect(() => {
    const m = /^#ready=([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(window.location.hash);
    const s = m ? findSpray(m[1]) : undefined;
    if (!s || s.status !== 'sent') return;
    const seed = bs58.decode(s.seed);
    const meta = { host: s.host, message: s.message, ngn: s.ngn, shares: s.shares };
    setDone({ ...meta, host: s.host ?? '', guestLink: sprayLink(s.envelope, seed, meta), tvLink: sprayLink(s.envelope, seed, meta, { tv: true }) });
  }, []);
  useEffect(() => {
    setFunds(null);
    if (!publicKey) return;
    setGate(false);
    readSenderFunds(connection, publicKey).then(setFunds).catch(() => undefined);
  }, [publicKey, connection]);

  const each = shares ? total / shares : 0;
  const ref = market.rates?.referenceNgnPerUsd ?? null;
  const solNgn = market.quotes.sol?.priceNgn ?? null;
  // What the sender spends in SOL: per share, the SOL that rides in it (a guest's claim costs) + its dollar-account rent; plus network fees.
  const perShareSol = solCost(1, 0, SPRAY_SHARE_SOL_LAMPORTS) / 1e9;
  const feeSol = solCost(shares, fundingTxs(shares), SPRAY_SHARE_SOL_LAMPORTS) / 1e9;
  const feeNgn = solNgn ? feeSol * solNgn : null;
  const perShareNgn = solNgn ? perShareSol * solNgn : null;
  const needUsdcRaw = ref ? BigInt(usdToUsdcRaw(total / ref)) : 0n;
  const short = funds ? fundsShortfall(funds, { usdcRaw: needUsdcRaw, lamports: solNeeded(shares, fundingTxs(shares), SPRAY_SHARE_SOL_LAMPORTS) }, 'this Spray') : [];
  const tooSmall = total < SPRAY_MIN_SHARE_NGN * shares;
  const ready = !!ref && !tooSmall && host.trim().length > 0;

  const make = async () => {
    setErr(null);
    setErrLink(null);
    if (!publicKey || !signAllTransactions) { setGate(true); return; }
    if (!ready || !ref) return;
    try {
      const f = await readSenderFunds(connection, publicKey);
      setFunds(f);
      if (fundsShortfall(f, { usdcRaw: BigInt(usdToUsdcRaw(total / ref)), lamports: solNeeded(shares, fundingTxs(shares), SPRAY_SHARE_SOL_LAMPORTS) }).length) return;
    } catch { /* can't read: the wallet's own check decides, with a friendly message */ }
    setSenderName(host.trim());
    const seed = newSeed();
    const envelope = envelopeKeypair(seed).publicKey.toBase58();
    const keys = sharePubkeys(seed, shares);
    const usdcTotalRaw = usdToUsdcRaw(total / ref);
    // Save the seed BEFORE money moves, so a crash can't lose the envelope (unclaimed shares come back from the party screen).
    const record: MySpray = {
      envelope, seed: bs58.encode(seed), sender: publicKey.toBase58(), shares, ngn: total, usdcTotalRaw,
      host: host.trim(), message: message.trim() || undefined, createdAt: Date.now(), signatures: [], status: 'signing',
    };
    upsertSpray(record);
    let submitted = false;
    try {
      setBusy('building');
      const built = await sprayBuild({ sender: publicKey.toBase58(), envelopePubkey: envelope, sharePubkeys: keys, usdcTotalRaw, split });
      setBusy('signing');
      const signed = await signAllTransactions(built.txsBase64.map((b) => decodeTx(b) as VersionedTransaction));
      submitted = true;
      setBusy('sending');
      const sigs: string[] = [];
      for (const tx of signed) sigs.push((await claimSubmit({ signedTxBase64: bytesToB64(tx.serialize()) })).signature);
      upsertSpray({ ...record, signatures: sigs, status: 'sent' });
      // 'Your Spray is ready': the host shares the guest link (group chat, copy) and sends the party screen to the TV.
      const meta = { host: host.trim(), message: message.trim() || undefined, ngn: total, shares };
      setDone({ ...meta, split, guestLink: sprayLink(envelope, seed, meta), tvLink: sprayLink(envelope, seed, meta, { tv: true }) });
      // Only the public envelope goes in the address bar (in the #fragment, never sent to a server); the seed stays in this
      // device's record. A reload then comes back to this screen instead of an empty form.
      window.history.replaceState(window.history.state, '', `/spray#ready=${envelope}`);
    } catch (e) {
      upsertSpray({ ...record, status: 'failed' });
      setErr(friendlySendError(e, { signed: submitted }));
      // Signed: some shares may be funded. The party screen (this device) shows them and can take them back.
      if (submitted) setErrLink(sprayLink(envelope, seed, { host: host.trim(), message: message.trim() || undefined, ngn: total, shares }, { tv: true }));
    } finally {
      setBusy(null);
    }
  };

  if (done) return <SprayReady {...done} />;

  if (gate && !publicKey && !connecting) {
    return (
      <WalletGate title="Spray at the party" returnPath="/spray" onBack={() => setGate(false)}
        demo={{ href: '/spray?demo=1', label: 'No wallet? See a demo party screen' }}
        badge={<span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">Spray</span>}
        need={`To spray, you need a Solana wallet (Phantom) with about $${ref ? Math.ceil(total / ref) : '--'} USDC for ${formatNaira(total)}, plus about ${feeSol.toFixed(2)} SOL for ${shares} shares.`} />
    );
  }

  const label = !publicKey ? 'Connect a wallet' : short.length ? 'Not enough in your wallet' : busy === 'building' ? 'Getting it ready…' : busy === 'signing' ? 'Confirm in your wallet…' : busy === 'sending' ? 'Filling the envelope…' : 'Make the envelope';

  return (
    <Screen>
      <div className="flex items-center justify-between">
        <Wordmark><span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">Spray</span></Wordmark>
        {publicKey ? (
          <button type="button" onClick={() => void disconnect()} className="min-h-12 rounded-full px-3 text-sm text-muted-foreground hover:bg-muted" title="Disconnect">
            {wallet?.adapter.name ?? 'Wallet'} · {shortAddr(publicKey.toBase58())}
          </button>
        ) : null}
      </div>
      <h1 className="title mt-4">Spray at the party</h1>
      <p className="mt-2 text-muted-foreground">Like cash thrown at a party: first come, first served.</p>
      <a href="/spray?demo=1" className="mt-1 inline-flex min-h-12 items-center font-semibold text-primary underline underline-offset-[3px]">No money yet? See a party screen (demo)</a>

      <div className="mt-6 flex flex-col gap-5">
        <Field label="Total to spray" htmlFor="total">
          <div className="flex min-h-[64px] items-center rounded-[14px] border-[1.5px] border-input bg-card px-4 focus-within:border-primary">
            <span aria-hidden className="font-display text-[32px] font-extrabold">₦</span>
            <input id="total" inputMode="numeric" value={total ? total.toLocaleString('en-US') : ''}
              onChange={(e) => setTotal(Number(e.target.value.replace(/[^\d]/g, '')) || 0)}
              className="tabular w-full bg-transparent pl-1 font-display text-[32px] font-extrabold focus:outline-none" />
          </div>
          {tooSmall ? <p role="alert" className="text-sm text-accent-foreground">Each share needs at least {formatNaira(SPRAY_MIN_SHARE_NGN)}.</p> : null}
        </Field>
        <div>
          <p className="text-sm font-medium text-muted-foreground">How many people can catch?</p>
          <div className="mt-1.5 flex items-center gap-4">
            <button type="button" aria-label="Fewer" disabled={shares <= 2} onClick={() => setShares((s) => Math.max(2, s - 1))} className="h-12 w-12 rounded-[14px] bg-muted text-2xl font-semibold disabled:opacity-40">−</button>
            <span className="tabular min-w-10 text-center font-display text-3xl font-extrabold" aria-live="polite">{shares}</span>
            <button type="button" aria-label="More" disabled={shares >= SPRAY_MAX_SHARES} onClick={() => setShares((s) => Math.min(SPRAY_MAX_SHARES, s + 1))} className="h-12 w-12 rounded-[14px] bg-muted text-2xl font-semibold disabled:opacity-40">+</button>
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-muted-foreground">How to split it</p>
          <div role="radiogroup" aria-label="How to split it" className="mt-1.5 grid grid-cols-2 gap-1 rounded-[16px] bg-muted p-1">
            {(['equal', 'lucky'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={split === k} onClick={() => setSplit(k)}
                aria-label={k === 'equal' ? 'Equal' : 'Lucky'} aria-describedby={`spray-split-${k}-note`}
                className={cx('relative min-h-14 rounded-[12px] border-2 px-3 py-2 text-left transition-colors',
                  split === k ? 'border-primary bg-secondary text-secondary-foreground' : 'border-transparent opacity-80 hover:opacity-100')}>
                {split === k ? <span aria-hidden className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><CheckIcon size={13} /></span> : null}
                <span className="block font-[650]">{k === 'equal' ? 'Equal' : 'Lucky'}</span>
                <span id={`spray-split-${k}-note`} className={cx('tabular block text-sm', split === k ? 'text-secondary-foreground' : 'text-muted-foreground')}>{k === 'equal' ? `${formatNaira(each)} each` : `${formatNaira(SPRAY_MIN_SHARE_NGN)} and up`}</span>
              </button>
            ))}
          </div>
        </div>
        <Field label="Your first name (on the screen)" htmlFor="spray-host">
          <input id="spray-host" className={inputCls} value={host} onChange={(e) => setHost(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="Victor" />
        </Field>
        <Field label="Message" htmlFor="spray-msg">
          <input id="spray-msg" className={inputCls} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={80} />
        </Field>
        <div className="rounded-[20px] border border-border bg-card px-4 py-1.5">
          <Row label={`Opening costs for guests (about ${perShareNgn ? formatNaira(perShareNgn) : `${perShareSol.toFixed(3)} SOL`} each; they keep what is left)`}
            value={feeNgn == null ? <Skeleton className="w-16" /> : formatNaira(feeNgn)} />
          <Row label="You pay" strong value={feeNgn == null ? <Skeleton className="w-20" /> : formatNaira(total + feeNgn)} />
          {funds ? <Row label="In your wallet" value={formatFunds(funds)} /> : null}
        </div>
        <Caption>
          Why the cost? Each share carries about {perShareNgn ? `${formatNaira(perShareNgn)} of SOL` : `${perShareSol.toFixed(3)} SOL`} so a guest can open it with no wallet; it goes with the share to whoever catches it.
          Shares nobody catches come back to you from the party screen, SOL included.
          {' '}Naira amounts use CoinGecko&apos;s rate. <CgCredit parts={[...rateParts(market.rates), ...quoteParts(market.quotes.sol)]} />.
        </Caption>
        <Caption>Anyone with the link can catch a share.</Caption>
        {short.length ? <Note icon="!">{short.map((l) => <span key={l} className="block">{l}</span>)}<span className="mt-1 block">Add some to your wallet, or spray less.</span></Note> : null}
        {err ? <Note icon="!">{errLink ? "We couldn't confirm the envelope yet. Open the party screen in a minute to check; shares nobody catches can be taken back there." : err}{errLink ? <a href={errLink} className="mt-1 block font-semibold underline underline-offset-[3px]">Open the party screen</a> : null}</Note> : null}
      </div>
      <BottomActions>
        <Button onClick={() => void make()} disabled={!!busy || (!!publicKey && (!ready || short.length > 0))}>{label}</Button>
      </BottomActions>
    </Screen>
  );
}
