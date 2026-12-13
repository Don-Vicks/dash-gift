'use client';
import { useState } from 'react';
import { BottomActions, Button, Caption, ChatIcon, LinkButton, Note, Screen } from '@/components/ui';
import { QrCode } from '@/components/QrCode';
import { DemoBanner } from '@/components/claim/Screens';
import { formatNaira } from '@/lib/client/format';
import { shareOnWhatsApp, shareText } from '@/lib/client/links';
import type { MyDash } from '@/lib/client/storage';

/** What the chat preview will look like (an approximation of the per-gift OG card from /api/og/gift). */
export function PreviewCard({ from, ngn, message }: { from?: string; ngn: number; message?: string }) {
  return (
    <div className="overflow-hidden rounded-[16px] border border-border bg-card">
      <div className="flex items-center gap-4 bg-primary p-4 text-primary-foreground">
        <span aria-hidden className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-gold font-display text-xl font-extrabold text-gold-foreground">₦</span>
        <div className="min-w-0">
          <p className="text-sm opacity-90">{from || 'Your friend'} sent you a Dash</p>
          <p className="font-display text-[28px] font-extrabold leading-8 tracking-[-0.02em] tabular">{formatNaira(ngn)}</p>
          {message ? <p className="truncate text-sm opacity-90">{message}</p> : null}
        </div>
      </div>
      <p className="px-4 py-2 text-[13px] text-muted-foreground">dash<span className="text-gold-text">.</span> · Tap to open · Data by CoinGecko API</p>
    </div>
  );
}

export function ShareScreen({ dash, onAnother, demo = false }: { dash: MyDash; onAnother: () => void; demo?: boolean }) {
  const [copied, setCopied] = useState(false);
  const meta = { from: dash.from, message: dash.message, ngn: dash.ngn };
  const copy = async () => {
    try { await navigator.clipboard.writeText(dash.link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };
  return (
    <Screen>
      {demo ? <DemoBanner label="Demo · no money moved" /> : null}
      <p className="pt-4 text-sm font-semibold text-up">✓ Ready to send</p>
      <h1 className="title mt-1">Your Dash is wrapped</h1>
      <p className="mt-2 text-muted-foreground">This is the card they will see in the chat.</p>
      <div className="mt-4"><PreviewCard {...meta} /></div>
      {dash.pin ? (
        <div className="mt-4 rounded-[20px] border-[1.5px] border-primary bg-card p-4">
          <p className="text-sm text-muted-foreground">PIN for this gift</p>
          <p className="tabular font-display text-[32px] font-extrabold tracking-[0.3em]">{dash.pin}</p>
          <p className="text-sm text-muted-foreground">Tell them by voice or SMS, not in the same chat as the link.</p>
        </div>
      ) : null}
      <Note className="mt-4" icon="!"><b>Wait for the picture.</b> When WhatsApp opens, your message and link are already filled in. Wait until the gift card shows above it, then press send. A quick voice note helps them know it&apos;s really you.</Note>
      <div className="mt-5 flex items-center gap-4">
        <div className="flex-none rounded-[16px] border border-border bg-white p-2"><QrCode value={dash.link} size={128} label="QR code for the gift link" /></div>
        <p className="text-sm leading-5 text-muted-foreground">
          Or let them scan this. Treat the link like cash in an envelope: anyone who has it can open it. You can take it back until it&apos;s opened.
        </p>
      </div>
      <BottomActions>
        <LinkButton href={shareOnWhatsApp(shareText(dash.link, meta))} target="_blank" rel="noopener noreferrer"><ChatIcon />Share on WhatsApp</LinkButton>
        <Button variant="ghost" onClick={() => void copy()} aria-live="polite">{copied ? 'Copied' : 'Copy link'}</Button>
        <Button variant="link" onClick={onAnother}>Send another</Button>
        <Caption className="text-center">{demo ? 'Demo: nothing was saved or sent. The demo link always opens the ₦20,000 demo gift.' : 'Saved in My Dashes on this device.'}</Caption>
      </BottomActions>
    </Screen>
  );
}
