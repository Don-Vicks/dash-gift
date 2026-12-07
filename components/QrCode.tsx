'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** QR drawn locally (no third-party service sees the link). */
export function QrCode({ value, size = 200, label, dark = '#1B2A22', light = '#FFFFFF' }: { value: string; size?: number; label: string; dark?: string; light?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark, light } })
      .then((u) => live && setSrc(u))
      .catch(() => live && setSrc(null));
    return () => { live = false; };
  }, [value, size, dark, light]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} width={size} height={size} alt={label} className="block rounded-lg" />
  ) : (
    <span aria-hidden className="skeleton block" style={{ width: size, height: size }} />
  );
}
