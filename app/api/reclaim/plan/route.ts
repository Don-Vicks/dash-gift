import type { ReclaimPlanRequest, ReclaimPlanResponse } from '@/lib/api-contract';
import { assertPubkey, fail, json, readJson } from '@/lib/solana/http';
import { buildReclaim } from '@/lib/solana/reclaim';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const b = await readJson<ReclaimPlanRequest>(req);
    const r = await buildReclaim({ giftPubkey: assertPubkey(b.giftPubkey, 'giftPubkey'), to: assertPubkey(b.to, 'to') });
    return json<ReclaimPlanResponse>({ txBase64: r.txBase64 });
  } catch (e) {
    return fail(e);
  }
}
