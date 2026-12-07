'use client';
// Spray setup: ₦ total, how many can catch, equal or lucky, message → one wallet approval funds every share.
// Seed made here; envelope = key from the seed, share i = key from sha256(seed ‖ i) (lib/solana/spray.ts).
import { useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import type { VersionedTransaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { BottomActions, Button, Caption, Field, Note, Row, Screen, Wordmark, cx, inputCls } from '@/components/ui';
import { formatNaira, shortAddr } from '@/lib/client/format';
import { claimSubmit, sprayBuild, usdToUsdcRaw } from '@/lib/client/api';
import { newSeed } from '@/lib/client/gift';
import { getSenderName, setSenderName } from '@/lib/client/storage';
import { SPRAY_MAX_SHARES, SPRAY_MIN_SHARE_NGN, envelopeKeypair, sharePubkeys, sprayLink, upsertSpray, type MySpray } from '@/lib/client/spray';
import { bytesToB64, decodeTx } from '@/lib/client/tx';
import { useMarket } from '@/lib/client/useMarket';
import { GIFT_SOL_LAMPORTS } from '@/lib/solana/constants';

export function SpraySetup() {
  const { publicKey, signAllTransactions, wallet, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const market = useMarket(['sol']);
  const [total, setTotal] = useState(50_000);
  const [shares, setShares] = useState(10);
  const [split, setSplit] = useState<'equal' | 'lucky'>('lucky');
  const [message, setMessage] = useState('Happy 40th, Tolu!');
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState<null | 'building' | 'signing' | 'sending'>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setHost(getSenderName()); }, []);

  const each = shares ? total / shares : 0;
  const ref = market.rates?.referenceNgnPerUsd ?? null;
  const solNgn = market.quotes.sol?.priceNgn ?? null;
  const feeNgn = solNgn ? ((GIFT_SOL_LAMPORTS * shares) / 1e9) * solNgn : null;
  const tooSmall = total < SPRAY_MIN_SHARE_NGN * shares;
  const ready = !!ref && !tooSmall && host.trim().length > 0;

  const make = async () => {
    setErr(null);
    if (!publicKey || !signAllTransactions) { setVisible(true); return; }
    if (!ready || !ref) return;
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
    try {
      setBusy('building');
      const built = await sprayBuild({ sender: publicKey.toBase58(), envelopePubkey: envelope, sharePubkeys: keys, usdcTotalRaw, split });
      setBusy('signing');
      const signed = await signAllTransactions(built.txsBase64.map((b) => decodeTx(b) as VersionedTransaction));
      setBusy('sending');
      const sigs: string[] = [];
      for (const tx of signed) sigs.push((await claimSubmit({ signedTxBase64: bytesToB64(tx.serialize()) })).signature);
      upsertSpray({ ...record, signatures: sigs, status: 'sent' });
      window.location.assign(sprayLink(envelope, seed, { host: host.trim(), message: message.trim() || undefined, ngn: total, shares }, { tv: true }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const rejected = /reject|cancel|declin/i.test(msg);
      upsertSpray({ ...record, status: 'failed' });
      setErr(rejected ? 'You cancelled in your wallet. Nothing was sent.' : msg || 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const label = !publicKey ? 'Connect a wallet' : busy === 'building' ? 'Getting it ready…' : busy === 'signing' ? 'Confirm in your wallet…' : busy === 'sending' ? 'Filling the envelope…' : 'Make the envelope';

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
            <button type="button" aria-label="Fewer" onClick={() => setShares((s) => Math.max(2, s - 1))} className="h-12 w-12 rounded-[14px] bg-muted text-2xl font-semibold">−</button>
            <span className="tabular min-w-10 text-center font-display text-3xl font-extrabold" aria-live="polite">{shares}</span>
            <button type="button" aria-label="More" onClick={() => setShares((s) => Math.min(SPRAY_MAX_SHARES, s + 1))} className="h-12 w-12 rounded-[14px] bg-muted text-2xl font-semibold">+</button>
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-muted-foreground">How to split it</p>
          <div role="radiogroup" aria-label="How to split it" className="mt-1.5 grid grid-cols-2 gap-1 rounded-[16px] bg-muted p-1">
            {(['equal', 'lucky'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={split === k} onClick={() => setSplit(k)}
                className={cx('min-h-14 rounded-[12px] px-3 text-left', split === k && 'bg-card shadow-sm')}>
                <span className="block font-[650]">{k === 'equal' ? 'Equal' : 'Lucky'}</span>
                <span className="tabular block text-sm text-muted-foreground">{k === 'equal' ? `${formatNaira(each)} each` : `${formatNaira(SPRAY_MIN_SHARE_NGN)} and up`}</span>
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
          <Row label={`Sending fee (${shares} shares)`} value={formatNaira(feeNgn)} />
        </div>
        <Caption>Anyone with the link can catch a share. Shares nobody catches come back to you from the party screen.</Caption>
        {err ? <Note>{err}</Note> : null}
      </div>
      <BottomActions>
        <Button onClick={() => void make()} disabled={!!busy || (!!publicKey && !ready)}>{label}</Button>
      </BottomActions>
    </Screen>
  );
}
