// Decorative 7-day line (aria-hidden); the change is always stated in text beside it.
export function Sparkline({ points, dir, width = 72, height = 24 }: { points?: number[]; dir: 'up' | 'down' | 'flat'; width?: number; height?: number }) {
  if (!points || points.length < 2) return <svg aria-hidden width={width} height={height} />;
  const step = Math.max(1, Math.floor(points.length / 48));
  const pts = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  // Never stretch a tiny wobble to full height: the line spans at least 2% of the average price, centred, so a
  // stablecoin draws flat instead of jagged.
  const mean = pts.reduce((a, b) => a + b, 0) / pts.length;
  const span = Math.max(max - min, Math.abs(mean) * 0.02) || 1;
  const lo = (min + max) / 2 - span / 2;
  const d = pts
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${((i / (pts.length - 1)) * (width - 2) + 1).toFixed(1)},${(height - 2 - ((v - lo) / span) * (height - 4)).toFixed(1)}`)
    .join(' ');
  const color = dir === 'down' ? 'var(--down)' : dir === 'up' ? 'var(--up)' : 'var(--muted-foreground)';
  return (
    <svg aria-hidden width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block">
      <path d={d} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
