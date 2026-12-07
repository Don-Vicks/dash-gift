'use client';
// Owambe Night skin for Spray pages only: sets data-skin on <body> (and the wrapper, so SSR paints it right).
import { useEffect, type ReactNode } from 'react';

export function SpraySkin({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.body.dataset.skin = 'spray';
    return () => { delete document.body.dataset.skin; };
  }, []);
  return <div data-skin="spray" className="min-h-dvh bg-background text-foreground">{children}</div>;
}
