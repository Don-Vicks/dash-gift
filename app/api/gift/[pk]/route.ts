import type { GiftStateResponse } from '@/lib/api-contract';
import { assertPubkey, fail, json } from '@/lib/solana/http';
import { getConnection } from '@/lib/solana/rpc';
import { getGiftState } from '@/lib/solana/state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ pk: string }> }) {
  try {
    const { pk } = await ctx.params;
    const s = await getGiftState(getConnection(), assertPubkey(pk, 'pk'));
    return json<GiftStateResponse>({ giftPubkey: s.giftPubkey, usdcRaw: s.usdcRaw.toString(), lamports: s.lamports, claimed: s.claimed });
  } catch (e) {
    return fail(e, 400);
  }
}
