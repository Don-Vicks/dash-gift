'use client';
// Landing: the judge's first button is "Try a demo gift"; senders go to "Send a real Dash".
import { useEffect, useState } from 'react';
import { BottomActions, Button, Caption, LinkButton, Screen, Wordmark } from '@/components/ui';
import { SendFlow } from './SendFlow';
import { MyDashes } from './MyDashes';

export function Home() {
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('send') === '1') setSending(true);
  }, []);

  if (sending) {
    return <SendFlow onBack={() => { setSending(false); history.replaceState(null, '', '/'); }} />;
  }

  return (
    <Screen>
      <Wordmark />
      <section className="enter pt-8">
        <h1 className="font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.02em]">Send ₦20,000 of anything as a link.</h1>
        <p className="mt-4 text-lg leading-7 text-muted-foreground">
          They pick dollars, Solana coin, Apple shares or a safe coin, priced live in naira by CoinGecko. They get at least that value (CoinGecko price, less a 1.5% buffer), or nothing moves.
        </p>
      </section>
      <div className="enter-2 my-10" aria-hidden>
        <div className="env wobble">
          <div className="back" />
          <div className="flap" />
          <div className="tear" />
          <span className="seal">₦</span>
        </div>
      </div>
      <BottomActions>
        <LinkButton href="/demo">Try a demo gift</LinkButton>
        <Caption className="text-center">No wallet or money needed · 60 seconds</Caption>
        <Button variant="ghost" onClick={() => setSending(true)}>Send a real Dash</Button>
        <LinkButton variant="link" href="/spray">Spray at a party</LinkButton>
      </BottomActions>
      <MyDashes />
    </Screen>
  );
}
