import type { SprayStateResponse } from '@/lib/api-contract';
import { getNairaRates } from '@/lib/coingecko/rates';
import { assertPubkey, fail, json } from '@/lib/solana/http';
import { SPRAY_MAX_SHARES } from '@/lib/solana/spray';
import { getSprayView } from '@/lib/solana/spray-state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET(req: Request, ctx: { params: Promise<{ pk: string }> }) {
  try {
    const { pk } = await ctx.params;
    const envelope = assertPubkey(pk, 'pk');
    const nRaw = Number(new URL(req.url).searchParams.get('n'));
    const nHint = Number.isInteger(nRaw) && nRaw > 0 && nRaw <= SPRAY_MAX_SHARES ? nRaw : undefined;
    const [v, rates] = await Promise.all([getSprayView(envelope, nHint), getNairaRates().catch(() => null)]);
    const total = v.shares.reduce((s, x) => s + x.usdcRaw, 0n);
    const left = v.shares.filter((x) => x.status === 'funded').reduce((s, x) => s + x.usdcRaw, 0n);
    return json<SprayStateResponse>({
      envelope: v.envelope, n: v.n, found: v.found, fundedAt: v.fundedAt, sender: v.sender,
      totalRaw: total.toString(), leftRaw: left.toString(), ngnPerUsd: rates?.referenceNgnPerUsd,
      shares: v.shares.map((s) => ({ index: s.index, pubkey: s.pubkey, usdcRaw: s.usdcRaw.toString(), status: s.status, name: s.name, signature: s.signature, caughtAt: s.caughtAt })),
    });
  } catch (e) {
    return fail(e, 400);
  }
}
