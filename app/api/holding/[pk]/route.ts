import type { HoldingResponse, HoldingWithSinceResponse } from '@/lib/api-contract';
import { getHolding } from '@/lib/solana/holding';
import { findClaimSince } from '@/lib/solana/kept-since';
import { assertPubkey, fail, json } from '@/lib/solana/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request, ctx: { params: Promise<{ pk: string }> }) {
  try {
    const { pk } = await ctx.params;
    const key = assertPubkey(pk, 'pk');
    const wantSince = new URL(req.url).searchParams.get('since') === '1';
    const [h, since] = await Promise.all([
      getHolding(key),
      wantSince ? findClaimSince(key).catch(() => null) : Promise.resolve(undefined),
    ]);
    const body: HoldingResponse = {
      pubkey: h.pubkey, lamports: h.lamports, solNgn: h.solNgn, totalNgn: h.totalNgn, priceSource: h.priceSource, ts: h.ts,
      tokens: h.tokens.map((t) => ({
        mint: t.mint, pickId: t.pick?.id, symbol: t.pick?.symbol, label: t.pick?.label, amountRaw: t.amountRaw.toString(),
        decimals: t.decimals, uiAmount: t.uiAmount, priceUsd: t.priceUsd, priceNgn: t.priceNgn, valueNgn: t.valueNgn,
      })),
    };
    return json<HoldingWithSinceResponse>(wantSince ? { ...body, since } : body);
  } catch (e) {
    return fail(e, 400);
  }
}
