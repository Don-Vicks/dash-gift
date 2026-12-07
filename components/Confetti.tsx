// A single marigold burst, 24 pieces, 900 ms. Hidden under prefers-reduced-motion (globals.css).
import type { CSSProperties } from 'react';

const PIECES = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  const r = 110 + ((i * 37) % 70);
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r - 40, rot: (i * 47) % 360, gold: i % 3 !== 0 };
});

export function Confetti() {
  return (
    <div className="confetti" aria-hidden>
      {PIECES.map((p, i) => (
        <i
          key={i}
          style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--rot': `${p.rot}deg`, background: p.gold ? 'var(--gold)' : 'var(--primary)' } as CSSProperties}
        />
      ))}
    </div>
  );
}
