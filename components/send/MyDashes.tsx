'use client';
// "My Dashes": gifts sent from this device (localStorage). Unopened ones can be taken back.
import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import bs58 from 'bs58';
import { Button, Caption, Note, cx } from '@/components/ui';
import { ClaimPendingError, claimSubmit, getGift, reclaimPlan } from '@/lib/client/api';
import { formatDateWAT, formatNaira } from '@/lib/client/format';
import { keypairFromSeed, pinKeypairAsync } from '@/lib/client/gift';
import { listDashes, patchDash, type MyDash } from '@/lib/client/storage';
import { moveErrorWords } from '@/lib/client/move-errors';
import { signWithKey } from '@/lib/client/tx';
import { ShareScreen } from './ShareScreen';

const STATUS: Record<MyDash['status'], string> = {
  signing: 'Not sent', sent: 'Waiting to be opened', opened: 'Opened', 'taken-back': 'Taken back', failed: 'Not sent',
};

export function MyDashes() {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const [items, setItems] = useState<MyDash[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sharing, setSharing] = useState<MyDash | null>(null);

  const reload = useCallback(() => setItems(listDashes().filter((d) => d.status !== 'failed')), []);

  useEffect(() => {
    reload();
    // Refresh on-chain state for gifts still out.
    const out = listDashes().filter((d) => d.status === 'sent' || d.status === 'signing');
    Promise.allSettled(out.map(async (d) => {
      const g = await getGift(d.giftPubkey);
      if (d.status === 'signing' && g.usdcRaw !== '0') patchDash(d.giftPubkey, { status: 'sent' });
      else if (d.status === 'sent' && (g.claimed || g.usdcRaw === '0')) patchDash(d.giftPubkey, { status: 'opened' });
    })).then(reload);
  }, [reload]);

  const takeBack = async (d: MyDash) => {
    setErr(null);
    if (!publicKey) { setVisible(true); return; }
    setBusy(d.giftPubkey);
    let sent = false;
    try {
      const key = d.pin ? await pinKeypairAsync(bs58.decode(d.seed), d.pin) : keypairFromSeed(bs58.decode(d.seed));
      const plan = await reclaimPlan({ giftPubkey: d.giftPubkey, to: publicKey.toBase58() });
      sent = true;
      // Reclaims relay through /api/claim/submit, which sends any signed tx (lib/api-contract.ts, "Gift link shape").
      await claimSubmit({ signedTxBase64: signWithKey(plan.txBase64, key) });
      patchDash(d.giftPubkey, { status: 'taken-back' });
      reload();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Sent but not seen yet: not a failure, so don't say "couldn't".
      setErr(e instanceof ClaimPendingError ? msg : /EMPTY|claimed|already/i.test(msg) ? 'Too late: this gift was just opened.' : `We couldn't take it back yet. ${moveErrorWords(e, { sent }).text}`);
    } finally {
      setBusy(null); setConfirming(null);
    }
  };

  if (sharing) return <div className="fixed inset-0 z-40 overflow-y-auto bg-background"><ShareScreen dash={sharing} onAnother={() => setSharing(null)} /></div>;
  if (!items.length) return null;

  return (
    <section aria-labelledby="my-dashes" className="mt-10">
      <h2 id="my-dashes" className="font-display text-xl font-bold">My Dashes</h2>
      <Caption className="mt-1">Kept on this device only. Clearing your browser forgets them.</Caption>
      {err ? <Note className="mt-3" icon="!">{err}</Note> : null}
      <ul className="mt-3 flex flex-col gap-2.5">
        {items.map((d) => (
          <li key={d.giftPubkey} className="rounded-[20px] border border-border bg-card p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="tabular font-display text-xl font-extrabold">{formatNaira(d.ngn)}</span>
              <span className={cx('text-sm font-medium', d.status === 'opened' ? 'text-up' : 'text-muted-foreground')}>{STATUS[d.status]}</span>
            </div>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{d.message ?? 'No message'} · {formatDateWAT(d.createdAt)}</p>
            {d.status === 'sent' ? (
              confirming === d.giftPubkey ? (
                <div className="mt-3 flex flex-col gap-2">
                  <p className="text-sm">Take back this gift? The link will open empty.</p>
                  <Button variant="destructive" onClick={() => void takeBack(d)} disabled={busy === d.giftPubkey}>{busy === d.giftPubkey ? 'Taking it back…' : 'Take back this gift'}</Button>
                  <Button variant="link" onClick={() => setConfirming(null)}>Keep it out</Button>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="soft" onClick={() => setSharing(d)}>Share again</Button>
                  <Button variant="ghost" onClick={() => setConfirming(d.giftPubkey)}>Take back</Button>
                </div>
              )
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
