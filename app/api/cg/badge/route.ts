import { getBadge } from '@/lib/coingecko/badge';
import { resolvePick } from '@/lib/coingecko/tokens';
import { fail, message, ok } from '@/lib/coingecko/http';
import type { BadgeResponse } from '@/lib/api-contract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(req: Request) {
  const raw = (new URL(req.url).searchParams.get('mint') ?? '').trim();
  const { pick, mint } = resolvePick(raw);
  if (!BASE58.test(mint)) return fail(400, 'mint must be a Solana address (or a pick id)');
  try {
    const badge = await getBadge(mint);
    const body: BadgeResponse = { ...badge, pick };
    return ok(body);
  } catch (e) {
    return fail(502, message(e));
  }
}
