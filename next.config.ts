import type { NextConfig } from 'next';

// Gift and kept-link pages hold a secret in the URL fragment: no third-party scripts, no referrer, strict CSP.
const rpcOrigins = (() => {
  const urls = [process.env.NEXT_PUBLIC_SOLANA_RPC_URL, 'https://solana-rpc.publicnode.com'].filter(Boolean) as string[];
  const out = new Set<string>();
  for (const u of urls) {
    try { const o = new URL(u); out.add(o.origin); out.add(`wss://${o.host}`); } catch { /* ignore */ }
  }
  return [...out].join(' ');
})();

const isProd = process.env.NODE_ENV === 'production';
const SECRET_PAGE_CSP = [
  "default-src 'self'",
  // Next dev needs eval for HMR; production does not.
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${rpcOrigins}${isProd ? '' : ' ws:'}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const secretHeaders = [
  { key: 'Content-Security-Policy', value: SECRET_PAGE_CSP },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return { beforeFiles: [{ source: '/.well-known/assetlinks.json', destination: '/api/assetlinks' }], afterFiles: [], fallback: [] };
  },
  async headers() {
    return [
      { source: '/g/:path*', headers: secretHeaders },
      { source: '/k/:path*', headers: secretHeaders },
      { source: '/s/:path*', headers: secretHeaders },
    ];
  },
};

export default nextConfig;
