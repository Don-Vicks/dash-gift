'use client';
// Landing: the judge's first button is "Try a demo gift"; senders go to "Send a real Dash".
import { useEffect, useState } from 'react';
import { SendFlow } from './SendFlow';
import { Landing } from './Landing';

export function Home() {
  const [sending, setSending] = useState(false);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('send') === '1') setSending(true);
    if (q.get('demo') === '1') setDemo(true);
  }, []);

  if (sending) {
    return <SendFlow demo={demo} onBack={() => { setSending(false); history.replaceState(null, '', '/'); }} />;
  }

  return <Landing onSend={() => setSending(true)} />;
}
