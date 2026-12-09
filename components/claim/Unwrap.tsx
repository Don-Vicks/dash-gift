'use client';
// Unwrap: the envelope rests with a slow wobble; on tap the seal pops, the flap opens, the card slides up
// and the amount counts up. Reduced motion: cross-fade, no count-up.
import { useEffect, useRef, useState } from 'react';
import { BottomActions, Button, Caption, CgCredit, Screen, Skeleton } from '@/components/ui';
import { formatNaira, nairaAria, type CgPart } from '@/lib/client/format';
import { capFirst } from '@/lib/client/sender';

function useCountUp(target: number | null, run: boolean, ms = 700) {
  const [v, setV] = useState(0);
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (!run || target == null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(target); return; }
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setV(Math.round(target * eased));
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [target, run, ms]);
  return v;
}

export function Unwrap({ from, message, ngn, credit, onNext, banner }: {
  from: string; message?: string; ngn: number | null; credit?: CgPart[]; onNext: () => void; banner?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const shown = useCountUp(ngn, open);

  const pop = () => {
    if (open) return;
    try { navigator.vibrate?.(12); } catch { /* not supported */ }
    setOpen(true);
  };

  return (
    <Screen>
      {banner}
      <div className="pt-8 text-center enter">
        <p className="text-base font-medium text-muted-foreground">{capFirst(from)} sent you a Dash</p>
        {/* Once open, the amount is on the card, so this heading folds away instead of leaving an empty band. */}
        <div className={`grid transition-[grid-template-rows,opacity] duration-500 ${open ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'}`} aria-hidden={open || undefined}>
          <div className="overflow-hidden">
            <p className="title-xl mt-1" aria-label={open ? undefined : nairaAria(ngn)}>{ngn == null ? <Skeleton className="h-12 w-48" /> : formatNaira(ngn)}</p>
          </div>
        </div>
        {message ? <p className="mt-2 text-lg leading-6">“{message}”</p> : null}
      </div>

      {/* When open, the flap swings up above the envelope; push it down so the flap clears the message. */}
      <div className={`mb-4 transition-[margin] duration-500 ${open ? 'mt-36' : 'mt-14'}`}>
        <div className={`env ${open ? 'open' : 'wobble'}`}>
          <div className="back" />
          <div className="letter" aria-live="polite">
            {open ? (
              <>
                <span className="font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.02em] tabular" aria-label={nairaAria(ngn)}>{formatNaira(shown)}</span>
                <span className="text-sm text-muted-foreground">from {from}</span>
              </>
            ) : null}
          </div>
          <div className="flap" />
          <div className="tear" />
          <button type="button" className="seal" onClick={pop} aria-label="Open the envelope">₦</button>
        </div>
        {!open ? <Caption className="mt-4 text-center">Tap the seal to open</Caption> : null}
      </div>

      <BottomActions>
        {!open ? (
          <Button onClick={pop} disabled={ngn == null}>Open my gift</Button>
        ) : (
          <Button onClick={onNext} className="enter-3">Choose how to get it</Button>
        )}
        <Caption className="text-center">Free for you. No app or sign-up.<br /><CgCredit parts={credit} /></Caption>
      </BottomActions>
    </Screen>
  );
}
