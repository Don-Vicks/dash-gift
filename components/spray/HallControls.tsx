'use client';
// Party screen controls for a TV or laptop in a hall: full screen, opt-in sound, and keep the screen awake.
// The buttons fade after 3 s with no mouse movement (and the cursor hides) so the screen films clean;
// any mouse movement, key press or touch brings them back. Everything is undone when the screen is left.
import { useEffect, useState } from 'react';
import { setSound, soundOn } from '@/lib/client/party-sound';

const IDLE_MS = 3_000;
const PILL = 'min-h-11 rounded-full border border-border bg-[#150F1F]/70 px-4 text-sm font-semibold text-white hover:bg-[#150F1F]';

export function HallControls() {
  const [canFull, setCanFull] = useState(false);
  const [full, setFull] = useState(false);
  const [sound, setSoundState] = useState(false);
  const [noWake, setNoWake] = useState(false);
  const [idle, setIdle] = useState(false);

  // Full screen: the label follows the browser (Esc also leaves full screen).
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const sync = () => setFull(!!document.fullscreenElement);
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  // Sound starts off on every visit, and goes off again when the screen is left.
  useEffect(() => {
    setSound(false);
    return () => setSound(false);
  }, []);

  // Keep the screen awake. The browser drops the lock when the tab is hidden, so ask again when it is back.
  useEffect(() => {
    let alive = true;
    let lock: WakeLockSentinel | null = null;
    const ask = async () => {
      if (!('wakeLock' in navigator)) { setNoWake(true); return; }
      if (lock && !lock.released) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (!alive) { void l.release().catch(() => undefined); return; }
        lock = l;
        setNoWake(false);
      } catch {
        if (alive) setNoWake(true);
      }
    };
    void ask();
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      void ask();
      if (soundOn()) setSound(true); // phones pause audio in the background
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  // Idle: fade the buttons and hide the cursor; any movement, key or touch brings them back.
  useEffect(() => {
    const html = document.documentElement;
    let t: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      setIdle(false);
      html.classList.remove('hide-cursor');
      clearTimeout(t);
      t = setTimeout(() => { setIdle(true); html.classList.add('hide-cursor'); }, IDLE_MS);
    };
    wake();
    const events = ['mousemove', 'keydown', 'touchstart', 'pointerdown'] as const;
    for (const e of events) window.addEventListener(e, wake, { passive: true });
    return () => {
      clearTimeout(t);
      for (const e of events) window.removeEventListener(e, wake);
      html.classList.remove('hide-cursor');
    };
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  };
  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    setSoundState(on);
  };

  return (
    <div className={`flex flex-col items-center gap-1.5 transition-opacity duration-500 focus-within:opacity-100 motion-reduce:transition-none lg:items-start ${idle ? 'opacity-30' : 'opacity-100'}`}>
      <div className="flex flex-wrap justify-center gap-2">
        {canFull ? (
          <button type="button" onClick={toggleFull} className={PILL}>{full ? 'Exit full screen' : 'Full screen'}</button>
        ) : null}
        <button type="button" onClick={toggleSound} aria-pressed={sound} className={PILL}>{sound ? 'Sound on' : 'Sound off'}</button>
      </div>
      {noWake ? <p className="text-xs text-white/80">Keep this screen from sleeping in your settings</p> : null}
    </div>
  );
}
