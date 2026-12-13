'use client';
// Sender: ₦ amount + message → seed in the browser → /api/send/build → wallet signs → Share.
import { useCallback, useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import bs58 from 'bs58';
import { BackButton, BottomActions, Button, Caption, CgCredit, Field, Note, Row, Screen, Wordmark, cx, inputCls } from '@/components/ui';
import { formatNaira, formatRate, formatUsd, quoteParts, rateParts, shortAddr } from '@/lib/client/format';
import { sendBuild, usdToUsdcRaw } from '@/lib/client/api';
import { PIN_RE, keypairFromSeed, newPin, newSeed, pinKeypairAsync } from '@/lib/client/gift';
import { giftLink, siteOrigin } from '@/lib/client/links';
import { getSenderName, patchDash, setSenderName, upsertDash, type MyDash } from '@/lib/client/storage';
import { decodeTx } from '@/lib/client/tx';
import { useMarket } from '@/lib/client/useMarket';
import { GIFT_SOL_LAMPORTS, MAX_GIFT_NGN } from '@/lib/solana/constants';
import { DemoBanner } from '@/components/claim/Screens';
import { ShareScreen } from './ShareScreen';
import { WalletGate } from './WalletGate';
import { SenderError, formatFunds, friendlySendError, fundsShortfall, readSenderFunds, solCost, solNeeded, type SenderFunds } from './funds';

const MIN_NGN = 1_000;
const MAX_NGN = MAX_GIFT_NGN;
const PRESET_NGN = [5_000, 10_000, 20_000, 50_000];
/** SOL the sender spends per gift: the SOL that rides in the gift, its dollar-account rent and the network fee. */
const SEND_SOL = solCost(1, 1, GIFT_SOL_LAMPORTS) / 1e9;
const SEND_SOL_LABEL = `about ${SEND_SOL.toFixed(3)} SOL`;

function parseNgn(s: string): number {
  const n = Number(s.replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

async function waitForConfirm(connection: ReturnType<typeof useConnection>['connection'], sig: string, ms = 75_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const { value } = await connection.getSignatureStatuses([sig]);
    const s = value[0];
    if (s?.err) throw new SenderError('The transfer failed on chain. Nothing was taken except, at most, a tiny network fee.');
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new SenderError('Still waiting for the network. Check My Dashes in a minute; the link is saved there.');
}

/** demo: the real form with live rates, but no wallet: "Make my demo link" shares the /demo gift and nothing is saved or sent. */
export function SendFlow({ onBack, demo = false }: { onBack: () => void; demo?: boolean }) {
  const { publicKey, sendTransaction, wallet, disconnect, connecting } = useWallet();
  const { connection } = useConnection();
  const market = useMarket(['sol']);
  const [amount, setAmount] = useState('20,000');
  const [message, setMessage] = useState('Merry Christmas Mum');
  const [name, setName] = useState('');
  const [pinOn, setPinOn] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState<null | 'building' | 'signing' | 'confirming'>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<MyDash | null>(null);
  const [funds, setFunds] = useState<SenderFunds | null>(null);
  const [short, setShort] = useState<string[]>([]);

  useEffect(() => { setName(getSenderName()); }, []);

  const ngn = parseNgn(amount);
  const ref = market.rates?.referenceNgnPerUsd ?? null;
  const street = market.rates?.streetNgnPerUsd ?? null;
  const usd = ref ? ngn / ref : null;
  const solNgn = market.quotes.sol?.priceNgn ?? null;
  const feeNgn = solNgn ? SEND_SOL * solNgn : null;
  const streetMore = ref && street ? Math.round(((street - ref) / ref) * 100) : null;
  const amountErr = ngn && ngn < MIN_NGN ? `The smallest Dash is ${formatNaira(MIN_NGN)}.` : ngn > MAX_NGN ? `The largest Dash is ${formatNaira(MAX_NGN)}.` : null;
  const pinErr = pinOn && !PIN_RE.test(pin) ? 'The PIN is 4 numbers.' : null;
  const ready = !!ref && ngn >= MIN_NGN && ngn <= MAX_NGN && name.trim().length > 0 && !pinErr;

  const needUsdcRaw = usd ? BigInt(usdToUsdcRaw(usd)) : 0n;
  const needLamports = solNeeded(1, 1, GIFT_SOL_LAMPORTS);

  // What's in the wallet, read once on connect and again right before building.
  const check = useCallback(async (): Promise<string[] | null> => {
    if (!publicKey) return null;
    try {
      const f = await readSenderFunds(connection, publicKey);
      setFunds(f);
      return fundsShortfall(f, { usdcRaw: needUsdcRaw, lamports: needLamports });
    } catch {
      return null; // can't read: let the wallet's own check decide, with a friendly message if it fails
    }
  }, [publicKey, connection, needUsdcRaw, needLamports]);

  useEffect(() => { setFunds(null); setShort([]); if (publicKey) void check(); }, [publicKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (funds) setShort(fundsShortfall(funds, { usdcRaw: needUsdcRaw, lamports: needLamports })); }, [funds, needUsdcRaw, needLamports]);

  const wrap = async () => {
    setErr(null);
    if (demo) {
      if (!ready) return;
      setDone({ giftPubkey: 'demo', seed: '', link: `${siteOrigin()}/demo`, ngn, usdcRaw: usd ? usdToUsdcRaw(usd) : '0', message: message.trim() || undefined, from: name.trim(), createdAt: Date.now(), status: 'sent' });
      return;
    }
    if (!publicKey || !ready || !usd) return;
    const gap = await check();
    if (gap?.length) { setShort(gap); return; }
    setSenderName(name.trim());
    const seed = newSeed();
    const lockPin = pinOn ? pin : undefined;
    setBusy('building');
    const kp = lockPin ? await pinKeypairAsync(seed, lockPin) : keypairFromSeed(seed);
    const giftPubkey = kp.publicKey.toBase58();
    const usdcRaw = usdToUsdcRaw(usd);
    const link = giftLink(giftPubkey, seed, { from: name.trim(), message: message.trim() || undefined, ngn }, undefined, lockPin);
    // Save the seed (and PIN) BEFORE money moves, so a crash can't lose the gift.
    const record: MyDash = { giftPubkey, seed: bs58.encode(seed), link, ngn, usdcRaw, message: message.trim() || undefined, from: name.trim(), createdAt: Date.now(), status: 'signing', ...(lockPin ? { pin: lockPin } : {}) };
    upsertDash(record);
    const progress = { signed: false };
    try {
      const built = await sendBuild({ sender: publicKey.toBase58(), giftPubkey, usdcRaw });
      setBusy('signing');
      const tx = decodeTx(built.txBase64);
      const sig = await sendTransaction(tx, connection);
      progress.signed = true;
      patchDash(giftPubkey, { signature: sig });
      setBusy('confirming');
      await waitForConfirm(connection, sig);
      patchDash(giftPubkey, { status: 'sent' });
      setDone({ ...record, status: 'sent', signature: sig });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!progress.signed && /reject|cancel|declin|denied/i.test(msg)) patchDash(giftPubkey, { status: 'failed' });
      setErr(friendlySendError(e, { signed: progress.signed }));
    } finally {
      setBusy(null);
    }
  };

  if (done) return <ShareScreen dash={done} demo={demo} onAnother={() => { setDone(null); }} />;

  if (!demo && !publicKey && !connecting) {
    const needUsd = Math.ceil(ref ? (ngn || 20_000) / ref : 14);
    return (
      <WalletGate title="Send a Dash" returnPath="/?send=1" onBack={onBack}
        demo={{ href: '/?send=1&demo=1', label: 'No wallet? Try sending a demo' }}
        need={`To send a ${formatNaira(ngn || 20_000)} Dash, you need the Phantom app with about $${needUsd} in USDC (digital dollars) and a little SOL (for network fees). You can buy both in an exchange app like Quidax or Luno and send them to Phantom. When you send, choose Solana as the network.`} />
    );
  }

  const label = demo ? 'Make my demo link' : !publicKey ? 'Connecting…' : short.length ? 'Not enough in your wallet' : busy === 'building' ? 'Getting it ready…' : busy === 'signing' ? 'Confirm in your wallet…' : busy === 'confirming' ? 'Sending…' : 'Make my gift link';

  return (
    <Screen>
      {demo ? <DemoBanner label="Demo · no wallet, no money moves" /> : null}
      <div className="flex items-center justify-between">
        <div className="flex items-center"><BackButton onClick={onBack} /><Wordmark /></div>
        {publicKey && !demo ? (
          <button type="button" onClick={() => void disconnect()} className="min-h-12 rounded-full px-3 text-sm text-muted-foreground hover:bg-muted" title="Disconnect">
            {wallet?.adapter.name ?? 'Wallet'} · {shortAddr(publicKey.toBase58())}
          </button>
        ) : null}
      </div>
      <h1 className="title mt-2">Send a Dash</h1>

      <form className="mt-5 flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void wrap(); }}>
        <Field label="How much?" htmlFor="amount" hint={<span className="tabular">{usd ? `About ${formatUsd(usd)}` : '--'} · they see it in naira</span>}>
          <div className="flex min-h-[64px] items-center rounded-[14px] border-[1.5px] border-input bg-card px-4 focus-within:border-primary">
            <span className="font-display text-[32px] font-extrabold" aria-hidden>₦</span>
            <input id="amount" inputMode="numeric" autoComplete="off" value={amount}
              onChange={(e) => { const n = parseNgn(e.target.value); setAmount(n ? n.toLocaleString('en-US') : ''); }}
              className="tabular w-full bg-transparent pl-1 font-display text-[32px] font-extrabold tracking-[-0.02em] focus:outline-none" aria-describedby="amount-err" />
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESET_NGN.map((p) => (
              <button key={p} type="button" onClick={() => setAmount(p.toLocaleString('en-US'))}
                className={cx('tabular min-h-12 rounded-full border-[1.5px] px-4 text-sm font-semibold', ngn === p ? 'border-primary bg-secondary text-secondary-foreground' : 'border-input')}>{formatNaira(p)}</button>
            ))}
          </div>
          {amountErr ? <p id="amount-err" role="alert" className="text-sm text-accent-foreground">{amountErr}</p> : null}
        </Field>
        <Field label="Your first name (on the card)" htmlFor="name">
          <input id="name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="Victor" />
        </Field>
        <Field label="Message on the card" htmlFor="msg">
          <input id="msg" className={inputCls} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={120} placeholder="Merry Christmas Mum" />
        </Field>

        <div className="rounded-[20px] border border-border bg-card p-4">
          <label className="flex min-h-12 cursor-pointer items-center gap-3">
            <input type="checkbox" className="h-5 w-5 flex-none accent-primary" checked={pinOn}
              onChange={(e) => { setPinOn(e.target.checked); if (e.target.checked && !pin) setPin(newPin()); }} />
            <span className="font-medium">Lock with a 4-digit PIN <span className="font-normal text-muted-foreground">(tell them by voice or SMS)</span></span>
          </label>
          {pinOn ? (
            <div className="mt-2 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input id="pin" aria-label="PIN" inputMode="numeric" autoComplete="off" maxLength={4} value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className={cx(inputCls, 'tabular w-36 text-center font-display text-2xl font-extrabold tracking-[0.3em]')} aria-describedby="pin-help" />
                <button type="button" onClick={() => setPin(newPin())} className="min-h-12 rounded-full border-[1.5px] border-input px-4 text-sm font-semibold text-primary hover:bg-muted">New PIN</button>
              </div>
              <p id="pin-help" className="text-sm text-muted-foreground">
                {pinErr ?? "Don't put the PIN in the same chat as the link. Someone who gets the link without the PIN opens an empty gift."}
              </p>
            </div>
          ) : null}
        </div>

        <div className="rounded-[20px] border border-border bg-card px-4 py-1.5">
          <Row label="Rate we use (CoinGecko)" value={`${formatRate(ref)} per $1`} />
          <Row label="Street rate today (Luno)" value={<>{formatRate(street)}{streetMore != null && streetMore > 0 ? <span className="text-muted-foreground"> ({streetMore}% more)</span> : null}</>} />
          <Row label={`Sending fee (${SEND_SOL_LABEL})`} value={formatNaira(feeNgn)} />
          <Row label="You pay" value={`${formatUsd(usd)} + ${SEND_SOL_LABEL}`} strong />
          {funds && !demo ? <Row label="In your wallet" value={formatFunds(funds)} /> : null}
        </div>
        <Caption>We work out your {formatNaira(ngn || 20_000)} at CoinGecko&apos;s rate.{streetMore != null && streetMore > 0 ? ' If they cash out at a street rate, they may get a little more naira.' : ''} Not opened? Take it back any time from My Dashes on this phone. The dollars and most of the fee come back. <CgCredit parts={[...rateParts(market.rates), ...quoteParts(market.quotes.sol)]} />.</Caption>
        {short.length ? (
          <Note icon="!">
            {short.map((l) => <span key={l} className="block">{l}</span>)}
            <span className="mt-1 block">Add USDC or SOL to Phantom from your exchange app (choose Solana as the network), or send a smaller Dash.</span>
            <button type="button" onClick={() => void check()} className="mt-1 min-h-10 font-semibold underline underline-offset-[3px]">Check again</button>
          </Note>
        ) : null}
        {err ? <Note icon="!">{err}</Note> : null}
        {market.error && !ref ? <Note>We can&apos;t reach the price service right now. Try again in a minute.</Note> : null}

        <BottomActions>
          <Button type="submit" disabled={demo ? !ready : !!busy || !publicKey || !ready || short.length > 0}>{label}</Button>
        </BottomActions>
      </form>
    </Screen>
  );
}
