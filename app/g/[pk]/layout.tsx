// /g loads no third-party scripts. Strict CSP as a <meta> (React 19 hoists it into <head>).
// TODO(config): the spec wants this as a response header too; add it in next.config.ts `headers()` (not a UI-owned file).
import type { ReactNode } from 'react';
import { PUBLIC_RPCS } from '@/lib/solana/constants';

function rpcOrigins(): string {
  const urls = [process.env.NEXT_PUBLIC_SOLANA_RPC_URL, PUBLIC_RPCS[0]].filter(Boolean) as string[];
  const out = new Set<string>();
  for (const u of urls) {
    try { const o = new URL(u); out.add(o.origin); out.add(`wss://${o.host}`); } catch { /* ignore */ }
  }
  return [...out].join(' ');
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${rpcOrigins()}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export default function GiftLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {process.env.NODE_ENV === 'production' ? <meta httpEquiv="Content-Security-Policy" content={CSP} /> : null}
      <meta name="referrer" content="no-referrer" />
      <meta name="robots" content="noindex, nofollow" />
      {children}
    </>
  );
}
