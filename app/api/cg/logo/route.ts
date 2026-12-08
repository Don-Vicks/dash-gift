// GET /api/cg/logo?mint=<mint>: the coin's logo from CoinGecko, served from Dash's own origin. Gift pages only load
// images from 'self' (strict CSP), and the receiver's phone never calls CoinGecko's image host directly.
// Only CoinGecko/GeckoTerminal image hosts are fetched (no open proxy); small images only; cached a day.
import { logoUrlOk } from '@/lib/coingecko/logo';
import { getTokenInfo } from '@/lib/coingecko/tokens';

export const runtime = 'nodejs';

const MAX_BYTES = 256 * 1024;
const cache = new Map<string, { at: number; type: string; body: ArrayBuffer } | null>();

const notFound = () => new Response(null, { status: 404, headers: { 'cache-control': 'public, max-age=3600' } });

export async function GET(req: Request) {
  const mint = new URL(req.url).searchParams.get('mint') ?? '';
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return notFound();
  let hit = cache.get(mint);
  if (hit === undefined || (hit && Date.now() - hit.at > 86_400_000)) {
    hit = null;
    try {
      const a = (await getTokenInfo(mint)).data.data.attributes;
      const src = [a.image?.small, a.image?.large, a.image_url].find(logoUrlOk);
      if (src) {
        const res = await fetch(src, { signal: AbortSignal.timeout(6000), redirect: 'error' });
        const type = res.headers.get('content-type') ?? '';
        const body = res.ok && /^image\/(png|jpeg|webp|gif|svg\+xml)/.test(type) ? await res.arrayBuffer() : null;
        if (body && body.byteLength <= MAX_BYTES) hit = { at: Date.now(), type, body };
      }
    } catch { /* no logo: the card shows its letter */ }
    if (cache.size > 500) cache.clear();
    cache.set(mint, hit);
  }
  if (!hit) return notFound();
  return new Response(hit.body, {
    headers: {
      'content-type': hit.type, 'cache-control': 'public, max-age=86400, s-maxage=604800', 'vercel-cdn-cache-control': 'max-age=604800',
      'x-content-type-options': 'nosniff', ...(hit.type.includes('svg') ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } : {}),
    },
  });
}
