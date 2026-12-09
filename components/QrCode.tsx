'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import QRCode from 'qrcode';

/**
 * QR drawn locally (no third-party service sees the link).
 * `ecl` 'L' keeps the modules bigger for a long link scanned from across a room. `style` sizes the image with CSS
 * (for example a clamp() width with height auto); the loading square then keeps the same width and stays square.
 */
export function QrCode({ value, size = 200, label, dark = '#1B2A22', light = '#FFFFFF', ecl = 'M', style }: {
  value: string; size?: number; label: string; dark?: string; light?: string; ecl?: 'L' | 'M'; style?: CSSProperties;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: ecl, color: { dark, light } })
      .then((u) => live && setSrc(u))
      .catch(() => live && setSrc(null));
    return () => { live = false; };
  }, [value, size, dark, light, ecl]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={size} height={size} alt={label} className="block rounded-lg" style={style} />
  ) : (
    <span aria-hidden className="skeleton block" style={style ? { ...style, height: 'auto', aspectRatio: '1 / 1' } : { width: size, height: size }} />
  );
}
