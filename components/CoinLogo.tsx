'use client';
// A coin's logo (CoinGecko, via Dash's own /api/cg/logo), with its letter mark until it loads or if there is none.
import { useEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui';

export function CoinLogo({ mint, mark, size = 44, className }: { mint?: string; mark: string; size?: number; className?: string }) {
  const [state, setState] = useState<'loading' | 'ok' | 'none'>(mint ? 'loading' : 'none');
  const img = useRef<HTMLImageElement>(null);
  // A cached image can finish before React attaches onLoad: check once after mount.
  useEffect(() => {
    const el = img.current;
    if (el?.complete) setState(el.naturalWidth > 0 ? 'ok' : 'none');
  }, [mint]);
  return (
    <span aria-hidden style={{ width: size, height: size }}
      className={cx('relative flex flex-none items-center justify-center overflow-hidden rounded-full bg-muted font-display text-base font-extrabold', className)}>
      {state !== 'ok' ? <span>{mark}</span> : null}
      {mint && state !== 'none' ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src={`/api/cg/logo?mint=${mint}`} alt="" width={size} height={size} decoding="async"
          onLoad={() => setState('ok')} onError={() => setState('none')}
          className={cx('absolute inset-0 h-full w-full object-cover', state === 'ok' ? 'opacity-100' : 'opacity-0')} />
      ) : null}
    </span>
  );
}
