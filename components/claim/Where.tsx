'use client';
// "Where should we keep it?" Keep it in this link (default) / I already have Phantom / Cash out to my bank.
import { useEffect, useId, useRef, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { useWallet } from '@solana/wallet-adapter-react';
import { PhantomWalletName } from '@solana/wallet-adapter-phantom';
import { BackButton, BottomActions, Button, Caption, CgCredit, CheckIcon, LinkButton, Note, Screen, Skeleton, cx, inputCls } from '@/components/ui';
import { formatNaira, type CgPart } from '@/lib/client/format';
import { whatsappShareUrl } from '@/lib/client/gift';
import { BANK_LABEL, BankPayout, usePajBanks, type BankAccount } from './BankPayout';

export type WhereKind = 'link' | 'phantom' | 'bank';
export const EXCHANGES = ['Yellow Card', 'Breet', 'Quidax', 'Other'] as const;

function Option({ selected, onSelect, title, tag, children }: { selected: boolean; onSelect: () => void; title: string; tag?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div
      role="radio" aria-checked={selected} aria-label={tag ? `${title} (${tag})` : title} aria-describedby={id} tabIndex={0} onClick={onSelect}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onSelect(); } }}
      className={cx('flex min-h-16 cursor-pointer items-start gap-3.5 rounded-[20px] bg-card p-4 text-card-foreground', selected ? 'border-[2.5px] border-primary p-[14.5px]' : 'border-[1.5px] border-border')}
    >
      <span aria-hidden className={cx('mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full border-2', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>{selected ? <CheckIcon size={14} /> : null}</span>
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-[650]">{title}{tag ? <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{tag}</span> : null}</span>
        <span id={id} className="mt-0.5 block text-sm leading-5 text-muted-foreground">{children}</span>
        {selected ? <span className="sr-only">Selected</span> : null}
      </span>
    </div>
  );
}

export function Where({ pickName, dollars, giftNgn, giftUsd, streetNgn, credit, where, setWhere, addrError, bankAddr, setBankAddr, exchange, setExchange, onNext, onBack, phantomAvailable, banner, demo }: {
  /** Full pick name ("Apple shares"), and whether the pick is already digital dollars. */
  pickName: string; dollars?: boolean; giftNgn: number | null; giftUsd?: number | null; streetNgn: number | null; where: WhereKind; setWhere: (w: WhereKind) => void;
  /** Where the naira rate on this screen came from, and when: for the CoinGecko credit. */
  credit?: CgPart[];
  /** The server refused the pasted address (a token account or program): shown under the address box. */
  addrError?: string | null;
  bankAddr: string; setBankAddr: (s: string) => void; exchange: string; setExchange: (s: string) => void;
  onNext: () => void; onBack: () => void; phantomAvailable: boolean;
  banner?: React.ReactNode;
  /** Demo: every option is shown, nothing connects and no address is asked for. */
  demo?: boolean;
}) {
  // She picked this a screen ago and may not know Paj: say what happens to the pick, and who pays her.
  const pajNote = dollars
    ? 'Your digital dollars go to Paj, and Paj pays naira into your account.'
    : `Cashing out skips ${pickName}. Your gift goes to Paj as digital dollars, and Paj pays naira into your account.`;
  const [addrErr, setAddrErr] = useState<string | null>(addrError ?? null);
  const paj = usePajBanks();
  const bankOn = !!paj?.enabled;
  const toBank = bankOn && exchange === BANK_LABEL;
  // The bank's address is only good once she has confirmed the name on this screen.
  const [account, setAccount] = useState<BankAccount | null>(null);
  const pajSeen = useRef(false);
  useEffect(() => {
    if (!paj || pajSeen.current) return;
    pajSeen.current = true;
    if (paj.enabled && !bankAddr) setExchange(BANK_LABEL); // naira straight to the bank is the default when it's on
    if (exchange === BANK_LABEL && !paj.enabled) setExchange(EXCHANGES[0]);
  }, [paj, bankAddr, exchange, setExchange]);
  useEffect(() => { if (exchange === BANK_LABEL && !account && bankAddr) setBankAddr(''); }, [exchange, account, bankAddr, setBankAddr]);
  const pickApp = (x: string) => {
    if ((x === BANK_LABEL) !== (exchange === BANK_LABEL)) { setBankAddr(''); setAccount(null); setAddrErr(null); }
    setExchange(x);
  };
  const next = () => {
    if (where === 'bank' && !demo) {
      try { new PublicKey(bankAddr.trim()); } catch { setAddrErr("That address doesn't look right. Copy it again from your app."); return; }
    }
    setAddrErr(null);
    onNext();
  };
  return (
    <Screen className="[&_input]:scroll-mb-28">
      {banner}
      <BackButton onClick={onBack} />
      <p className="text-sm font-medium text-muted-foreground">{pickName} · {formatNaira(giftNgn)}</p>
      <h1 className="title mt-1">Where should we keep it?</h1>
      <p className="mt-2 text-muted-foreground">You can move it later.</p>

      <div role="radiogroup" aria-label="Where should we keep it?" className="mt-5 flex flex-col gap-2.5">
        <Option selected={where === 'link'} onSelect={() => setWhere('link')} title="Keep it in this link" tag="Easiest">
          No app needed. We&apos;ll help you save the link to your own WhatsApp chat, so it&apos;s always there.
        </Option>
        {phantomAvailable || demo ? (
          <Option selected={where === 'phantom'} onSelect={() => setWhere('phantom')} title="I already have Phantom">
            Send it to the Phantom app on this phone.
          </Option>
        ) : null}
        <Option selected={where === 'bank'} onSelect={() => setWhere('bank')} title={bankOn ? 'Send naira to my bank account' : 'Cash out to my bank'} tag={bankOn ? 'Naira today' : undefined}>
          {/* Wait for the bank check before saying how, so the exchange wording doesn't flash first. */}
          {paj === null
            ? <><span className="sr-only">Checking how you can cash out</span><span className="block"><Skeleton className="w-11/12" /></span><span className="mt-1.5 block"><Skeleton className="w-2/3" /></span></>
            : bankOn
            ? <>Paj, a Nigerian payout company, pays it into your bank account as naira. Or use Yellow Card, Breet or Quidax.</>
            : <>Send it to Yellow Card, Breet or Quidax, then to your bank.{streetNgn ? ` About ${formatNaira(streetNgn)} at Luno's rate, from CoinGecko.` : ''}</>}
        </Option>
      </div>
      <Caption className="mt-3">Naira amounts are a guide. <CgCredit parts={credit} />.</Caption>

      {demo && where === 'phantom' ? (
        <Note className="enter mt-4">In a real gift, Phantom would ask you to connect here. This is a demo, so no wallet connects.</Note>
      ) : null}
      {where === 'bank' && paj === null ? (
        // Same as the option above: wait for the bank check, so the exchange form doesn't show and then switch.
        <div className="enter mt-4 flex flex-col gap-2"><span className="sr-only">Checking how you can cash out</span><Skeleton className="w-full" /><Skeleton className="w-3/4" /></div>
      ) : null}
      {demo && where === 'bank' && paj !== null ? (
        bankOn ? (
          <div className="enter mt-4 flex flex-col gap-3">
            <Note>{pajNote}</Note>
            <BankPayout demo usd={giftUsd ?? null} account={account} onAccount={setAccount} />
          </div>
        ) : (
          <Note className="enter mt-4">In a real gift, you&apos;d pick Yellow Card, Breet or Quidax and paste its USDC (Solana) address here. This is a demo, so there&apos;s nothing to paste.</Note>
        )
      ) : null}
      {where === 'bank' && !demo && paj !== null ? (
        <div className="enter mt-4 flex flex-col gap-3">
          <div role="radiogroup" aria-label="Your cash-out app" className="flex flex-wrap gap-2">
            {[...(bankOn ? [BANK_LABEL] : []), ...EXCHANGES].map((x) => (
              <button key={x} type="button" role="radio" aria-checked={exchange === x} aria-label={x} onClick={() => pickApp(x)}
                className={cx('min-h-12 rounded-full border-[1.5px] px-4 text-sm font-semibold', exchange === x ? 'border-primary bg-secondary text-secondary-foreground' : 'border-input')}>{x}</button>
            ))}
          </div>
          {toBank ? (
            <>
              <Note>{pajNote}</Note>
              <BankPayout usd={giftUsd ?? null} account={account} onAccount={(a) => { setAccount(a); setBankAddr(a?.address ?? ''); }} />
            </>
          ) : (<>
          <Note>
            {dollars ? 'Your gift goes as digital dollars, called USDC.' : `Cashing out skips ${pickName}: your gift goes as digital dollars, called USDC.`} In {exchange === 'Other' ? 'your app' : exchange}, tap Receive and choose <b>USDC</b> on <b>Solana</b>. Check both words before you copy the address.
          </Note>
          <label htmlFor="bank-addr" className="text-sm font-medium text-muted-foreground">Your {exchange === 'Other' ? 'app' : exchange} receive address</label>
          <input id="bank-addr" className={cx(inputCls, 'font-mono text-sm')} value={bankAddr} onChange={(e) => setBankAddr(e.target.value)} placeholder="Paste it here" autoComplete="off" autoCapitalize="off" spellCheck={false} />
          {addrErr ? <p role="alert" className="text-sm text-accent-foreground">{addrErr}</p> : null}
          </>)}
        </div>
      ) : null}

      <BottomActions sticky>
        <Button onClick={next} disabled={where === 'bank' && !demo && (!bankAddr.trim() || (toBank && !account))}>{demo ? (where === 'link' ? 'Next: save first (demo)' : 'Next: see the receipt (demo)') : 'Next'}</Button>
      </BottomActions>
    </Screen>
  );
}

/** "Save first, then open": the new link goes to her own WhatsApp before anything moves. */
export function SaveFirst({ link, saved, onSave, onNext, onBack, from, banner, demo }: {
  link: string; saved: boolean; onSave: () => void; onNext: () => void; onBack: () => void; from: string;
  banner?: React.ReactNode;
  /** Demo: the save button only marks it saved; nothing opens WhatsApp. */
  demo?: boolean;
}) {
  return (
    <Screen>
      {banner}
      <BackButton onClick={onBack} />
      <h1 className="title">First, save your link</h1>
      <p className="mt-2 text-muted-foreground">Your gift will live in a new link that only you have. Send it to yourself on WhatsApp so it&apos;s always there.</p>
      <ol className="mt-5 flex flex-col gap-3 text-[15px] leading-[22px]">
        <li className="flex gap-3"><span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground">1</span><span>Tap <b>Save to my WhatsApp</b>, then pick the chat with yourself (“Message yourself”).</span></li>
        <li className="flex gap-3"><span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground">2</span><span>Press send in WhatsApp, then come back here.</span></li>
      </ol>
      <Note className="mt-5">Treat the link like cash in an envelope. Don&apos;t forward it to anyone, not even {from}.</Note>
      <p className="mt-3 break-all rounded-[14px] bg-muted p-3 text-[13px] leading-[18px] text-muted-foreground" aria-label="Your new link">{link}</p>
      <BottomActions>
        {demo ? (
          <Button onClick={onSave} variant={saved ? 'ghost' : 'primary'}>{saved ? 'Saved (demo)' : 'Save to my WhatsApp (demo)'}</Button>
        ) : (
        <a href={whatsAppSelf(link, from)} target="_blank" rel="noopener noreferrer" onClick={onSave}
          className={cx('inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-[14px] px-[18px] font-[650]', saved ? 'border-[1.5px] border-input text-primary' : 'bg-primary text-primary-foreground shadow-[var(--primary-shadow)]')}>
          {saved ? 'Saved. Send it again' : 'Save to my WhatsApp'}
        </a>
        )}
        <Button onClick={onNext} disabled={!saved} variant={saved ? 'primary' : 'soft'}>I saved it. Next</Button>
      </BottomActions>
    </Screen>
  );
}

export function whatsAppSelf(link: string, from: string) {
  return whatsappShareUrl(`My Dash gift from ${from}. Keep this private, it's like cash: ${link}`);
}

/** Connects Phantom only when the receiver chose it. Must sit inside <WalletProvider phantomOnly>. */
export function PhantomConnect({ onKey, onBack, pageLink }: { onKey: (pubkey: string) => void; onBack: () => void; pageLink: string }) {
  const { select, connect, publicKey, wallet, connecting } = useWallet();
  const [err, setErr] = useState<string | null>(null);
  const installed = typeof window !== 'undefined' && !!(window as unknown as { phantom?: { solana?: unknown } }).phantom?.solana;
  // Phone without Phantom's in-app browser: open the FULL link (seed in the #fragment) there. The adapter's own
  // redirect would use window.location.href, which no longer has the fragment.
  const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const browseUrl = pageLink && typeof window !== 'undefined'
    ? `https://phantom.app/ul/browse/${encodeURIComponent(pageLink)}?ref=${encodeURIComponent(window.location.origin)}` : '';

  useEffect(() => { if (!wallet) select(PhantomWalletName); }, [wallet, select]);
  useEffect(() => { if (publicKey) onKey(publicKey.toBase58()); }, [publicKey, onKey]);

  const go = async () => {
    setErr(null);
    try { await connect(); } catch { setErr("Phantom didn't connect. Open Phantom, then try again."); }
  };

  return (
    <Screen>
      <BackButton onClick={onBack} />
      <h1 className="title">Open with Phantom</h1>
      {installed ? (
        <>
          <p className="mt-2 text-muted-foreground">Phantom will ask you to connect. Your gift goes straight there.</p>
          {err ? <Note className="mt-4">{err}</Note> : null}
          <BottomActions><Button onClick={go} disabled={connecting}>{connecting ? 'Waiting for Phantom…' : 'Connect Phantom'}</Button></BottomActions>
        </>
      ) : (
        <>
          <p className="mt-2 text-muted-foreground">{mobile && browseUrl ? 'Open this gift inside the Phantom app, or copy the link and paste it into Phantom\'s own browser.' : <>We can&apos;t see Phantom in this browser. Copy this link, open the Phantom app, and paste it into Phantom&apos;s own browser.</>}</p>
          <BottomActions>
            {mobile && browseUrl ? <LinkButton href={browseUrl} rel="noreferrer">Open in Phantom</LinkButton> : null}
            {mobile && browseUrl ? <Caption className="text-center">Only if the Phantom app is on this phone. Without it, the link would open on Phantom&apos;s website.</Caption> : null}
            <Button variant="ghost" onClick={() => void navigator.clipboard?.writeText(pageLink)}>Copy my gift link</Button>
            <Button variant="link" onClick={onBack}>Keep it in this link instead</Button>
          </BottomActions>
        </>
      )}
    </Screen>
  );
}
