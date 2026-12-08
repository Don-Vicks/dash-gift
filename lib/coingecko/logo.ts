// Which logo URLs the /api/cg/logo route may fetch: https on CoinGecko's own image hosts only (no open proxy).
const HOSTS = new Set(['coin-images.coingecko.com', 'assets.coingecko.com', 'assets.geckoterminal.com']);

export function logoUrlOk(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw) return false;
  try { const u = new URL(raw); return u.protocol === 'https:' && HOSTS.has(u.hostname); } catch { return false; }
}
