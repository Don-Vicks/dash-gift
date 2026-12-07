import { getHistory } from '@/lib/coingecko/history';
import { fail, message, ok } from '@/lib/coingecko/http';
import type { HistoryResponse } from '@/lib/api-contract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const id = (sp.get('id') ?? '').trim();
  if (!id) return fail(400, 'id is required, e.g. ?id=aaplx&days=180');
  const days = Number(sp.get('days') ?? 180);
  try {
    const body: HistoryResponse = await getHistory(id, Number.isFinite(days) ? days : 180);
    return ok(body);
  } catch (e) {
    return fail(502, message(e));
  }
}
