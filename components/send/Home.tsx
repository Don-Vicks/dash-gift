'use client';
// Landing: the judge's first button is "Try a demo gift"; senders go to "Send a real Dash".
import { useEffect, useState } from 'react';
import { SendFlow } from './SendFlow';
import { Landing } from './Landing';

export function Home() {
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('send') === '1') setSending(true);
  }, []);

  if (sending) {
    return <SendFlow onBack={() => { setSending(false); history.replaceState(null, '', '/'); }} />;
  }

  return <Landing onSend={() => setSending(true)} />;
}
