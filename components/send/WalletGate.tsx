'use client';
// Before any wallet prompt: say what sending needs, in plain words. Phantom first; on a phone, "connect" opens Dash
// inside the Phantom app (phones have no wallet extension), so the sender never sees the stock wallet list.
import { useEffect, useState, type ReactNode } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { WalletReadyState, type WalletName } from '@solana/wallet-adapter-base';
import { BackButton, BottomActions, Button, Caption, LinkButton, Note, Screen, Wordmark } from '@/components/ui';
import { GET_PHANTOM_URL, friendlySendError, isPhone, phantomBrowseUrl } from './funds';

const PHANTOM = 'Phantom' as WalletName<'Phantom'>;

export function WalletGate(props: {
  title: string;
  need: string;
  /** Path to reopen inside Phantom's browser on a phone, e.g. "/?send=1". */
  returnPath: string;
  onBack?: () => void;
  badge?: ReactNode;
  demo?: { href: string; label: string };
}) {
  const { wallets, wallet, select, connect, connecting, connected } = useWallet();
  const { setVisible } = useWalletModal();
  const [want, setWant] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  useEffect(() => { setPhone(isPhone()); }, []);

  const phantom = wallets.find((w) => w.adapter.name === PHANTOM);
  const phantomHere = phantom?.readyState === WalletReadyState.Installed;
  const otherHere = wallets.some((w) => w.adapter.name !== PHANTOM && w.readyState === WalletReadyState.Installed);

  // select() picks Phantom; connect once the provider has switched to it.
  useEffect(() => {
    if (!want || connected || connecting || wallet?.adapter.name !== PHANTOM) return;
    setWant(false);
    connect().catch((e) => setErr(friendlySendError(e)));
  }, [want, wallet, connected, connecting, connect]);

  const onConnect = () => {
    setErr(null);
    if (phantomHere) { select(PHANTOM); setWant(true); return; }
    if (phone) { window.location.assign(phantomBrowseUrl(window.location.origin + props.returnPath, window.location.origin)); return; }
    if (otherHere) { setVisible(true); return; }
    setErr("We can't find Phantom in this browser. Get Phantom, then come back to this page.");
  };

  return (
    <Screen>
      <div className="flex items-center">{props.onBack ? <BackButton onClick={props.onBack} /> : null}<Wordmark>{props.badge}</Wordmark></div>
      <h1 className="title mt-6">{props.title}</h1>
      <p className="mt-3 text-lg leading-7">{props.need}</p>
      <Caption className="mt-3">
        {phone && !phantomHere ? 'On a phone, “connect” opens this page inside the Phantom app.' : 'Phantom asks you to approve before anything moves.'}
      </Caption>
      {err ? <Note icon="!" className="mt-5">{err}</Note> : null}
      <BottomActions>
        <Button onClick={onConnect} disabled={connecting}>{connecting ? 'Connecting…' : 'I have it, connect'}</Button>
        <LinkButton variant="ghost" href={GET_PHANTOM_URL} target="_blank" rel="noopener noreferrer">Get Phantom</LinkButton>
        <LinkButton variant="link" href={props.demo?.href ?? '/demo'}>{props.demo?.label ?? 'No wallet? Try a demo gift instead'}</LinkButton>
      </BottomActions>
    </Screen>
  );
}
