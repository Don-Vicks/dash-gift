'use client';
// 'Your Spray is ready': after the envelope is funded, the host sends the guest link to the group chat, copies it, or
// sends the party screen link to themselves for the TV. Pure props (no wallet hooks), so the zero-funds demo
// (/spray?demo=1&ready=1) renders it outside the wallet provider.
import { useEffect, useRef, useState } from 'react';
import { BottomActions, Button, Caption, ChatIcon, LinkButton, Screen, Wordmark } from '@/components/ui';
import { formatNaira } from '@/lib/client/format';
import { shareOnWhatsApp } from '@/lib/client/links';
import { sprayShareText, sprayTvText } from '@/lib/client/spray';

export interface SprayReadyProps {
  host: string;
  message?: string;
  ngn: number;
  shares: number;
  split?: 'equal' | 'lucky';
  guestLink: string;
  tvLink: string;
  /** Zero-funds demo: gold banner, and the WhatsApp texts start with "[Demo] ". */
  demo?: boolean;
}

export function SprayReady({ host, message, ngn, shares, split, guestLink, tvLink, demo = false }: SprayReadyProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(guestLink);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the WhatsApp button still works */ }
  };
  const meta = { host, message, ngn, shares };
  const ready = !!guestLink && !!tvLink;
  const splitWord = split === 'lucky' ? ' (Lucky split)' : split === 'equal' ? ' (Equal split)' : '';

  return (
    <Screen>
      {demo ? (
        <div className="rounded-[14px] bg-gold px-4 py-2.5 text-sm font-semibold text-accent-foreground" role="note">
          Demo: no real money. These buttons share demo links to the pretend party.
        </div>
      ) : null}
      <div className={demo ? 'mt-3' : undefined}>
        <Wordmark><span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">Spray</span></Wordmark>
      </div>
      <p className="mt-6 text-sm font-semibold text-up">✓ The envelope is filled</p>
      <h1 className="title mt-1">Your Spray is ready!</h1>
      <p className="tabular mt-2 text-lg">{formatNaira(ngn)} in {shares} shares{splitWord}. First come, first served.</p>
      {message ? <p className="mt-1 text-muted-foreground">&ldquo;{message}&rdquo;</p> : null}

      <Caption className="mt-6">When WhatsApp opens, your message and link are already filled in. Wait for the Spray picture to show above it, then press send.</Caption>

      <BottomActions>
        <LinkButton href={ready ? shareOnWhatsApp(sprayShareText(guestLink, meta, { demo })) : undefined} aria-disabled={!ready}
          target="_blank" rel="noopener noreferrer"><ChatIcon />Send to the group chat</LinkButton>
        <Button variant="ghost" onClick={() => void copy()} disabled={!ready} aria-live="polite">{copied ? 'Copied!' : 'Copy link'}</Button>
        <LinkButton variant="soft" href={ready ? shareOnWhatsApp(sprayTvText(tvLink, { demo })) : undefined} aria-disabled={!ready}
          aria-describedby="spray-tv-note" target="_blank" rel="noopener noreferrer">Put it on the TV</LinkButton>
        <Caption className="text-center"><span id="spray-tv-note">Send it to yourself, then open it on the TV.</span></Caption>
        <LinkButton variant="link" href={ready ? tvLink : undefined}>Open the party screen here</LinkButton>
        <Caption className="text-center">
          Anyone with the link can catch a share, like cash thrown at a party. Only share it with your guests.
          {demo ? null : ' Shares nobody catches can be taken back from the party screen on this phone.'}
        </Caption>
      </BottomActions>
    </Screen>
  );
}

/** /spray?demo=1&ready=1: the ready screen with the demo party's values and zero-funds demo links. */
export function SprayReadyDemo(props: { host: string; message: string; ngn: number; shares: number }) {
  const [origin, setOrigin] = useState('');
  useEffect(() => { setOrigin(window.location.origin); }, []);
  return (
    <SprayReady {...props} split="lucky" demo
      guestLink={origin ? `${origin}/spray?demo=1&guest=1` : ''} tvLink={origin ? `${origin}/spray?demo=1` : ''} />
  );
}
