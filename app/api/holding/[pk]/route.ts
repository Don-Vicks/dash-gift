import type { HoldingResponse } from '@/lib/api-contract';
import { getHolding } from '@/lib/solana/holding';
import { assertPubkey, fail, json } from '@/lib/solana/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ pk: string }> }) {
  try {
    const { pk } = await ctx.params;
    const h = await getHolding(assertPubkey(pk, 'pk'));
    return json<HoldingResponse>({
      pubkey: h.pubkey, lamports: h.lamports, solNgn: h.solNgn, totalNgn: h.totalNgn, priceSource: h.priceSource, ts: h.ts,
      tokens: h.tokens.map((t) => ({
        mint: t.mint, pickId: t.pick?.id, symbol: t.pick?.symbol, label: t.pick?.label, amountRaw: t.amountRaw.toString(),
        decimals: t.decimals, uiAmount: t.uiAmount, priceUsd: t.priceUsd, priceNgn: t.priceNgn, valueNgn: t.valueNgn,
      })),
    });
  } catch (e) {
    return fail(e, 400);
  }
}
