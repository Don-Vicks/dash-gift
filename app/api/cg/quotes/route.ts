import { getPickQuotes } from '@/lib/coingecko/quotes';
import { fail, message, ok } from '@/lib/coingecko/http';
import type { QuotesResponse } from '@/lib/api-contract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return fail(400, 'ids is required, e.g. ?ids=usdc,sol,aaplx');
  if (ids.length > 20) return fail(400, 'At most 20 ids per request');
  try {
    const body: QuotesResponse = { quotes: await getPickQuotes(ids) };
    return ok(body);
  } catch (e) {
    return fail(502, message(e));
  }
}
