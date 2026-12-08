import type { GiftStateResponse } from '@/lib/api-contract';
import { assertPubkey, fail, json } from '@/lib/solana/http';
import { getConnection } from '@/lib/solana/rpc';
import { getGiftState } from '@/lib/solana/state';
import { getEmptyGiftHistory } from '@/lib/solana/gift-history';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ pk: string }> }) {
  try {
    const { pk } = await ctx.params;
    const conn = getConnection();
    const s = await getGiftState(conn, assertPubkey(pk, 'pk'));
    // Empty key: one more call says why (never funded / opened / taken back), so the page doesn't guess.
    const history = s.claimed ? await getEmptyGiftHistory(conn, s.giftPubkey) : undefined;
    return json<GiftStateResponse>({ giftPubkey: s.giftPubkey, usdcRaw: s.usdcRaw.toString(), lamports: s.lamports, claimed: s.claimed, ...(history ? { history } : {}) });
  } catch (e) {
    return fail(e, 400);
  }
}
