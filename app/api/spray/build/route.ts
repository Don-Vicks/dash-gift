import type { SprayBuildRequest, SprayBuildResponse } from '@/lib/api-contract';
import { getNairaRates } from '@/lib/coingecko/rates';
import { assertPubkey, fail, json, parseRaw, readJson } from '@/lib/solana/http';
import { minShareRaw, splitAmounts, SPRAY_MAX_SHARES } from '@/lib/solana/spray';
import { buildSprayFunding, SPRAY_LEAN_SOL_LAMPORTS } from '@/lib/solana/spray-fund';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const b = await readJson<SprayBuildRequest>(req);
    const sender = assertPubkey(b.sender, 'sender');
    const envelope = assertPubkey(b.envelopePubkey, 'envelopePubkey');
    if (!Array.isArray(b.sharePubkeys) || b.sharePubkeys.length < 2 || b.sharePubkeys.length > SPRAY_MAX_SHARES) {
      throw new Error(`sharePubkeys must list 2..${SPRAY_MAX_SHARES} keys`);
    }
    const shares = b.sharePubkeys.map((k, i) => assertPubkey(k, `sharePubkeys[${i}]`));
    const total = parseRaw(b.usdcTotalRaw, 'usdcTotalRaw');
    if (b.split !== 'equal' && b.split !== 'lucky') throw new Error('split must be equal or lucky');
    const rates = await getNairaRates();
    const min = minShareRaw(rates.referenceNgnPerUsd);
    const amounts = splitAmounts(total, shares.length, b.split, min);
    const r = await buildSprayFunding({
      sender, envelope, shares: shares.map((pubkey, i) => ({ pubkey, usdcRaw: amounts[i] })),
      lamportsPerShare: b.lean ? SPRAY_LEAN_SOL_LAMPORTS : undefined,
    });
    return json<SprayBuildResponse>({
      txsBase64: r.txs.map((t) => Buffer.from(t.tx.serialize()).toString('base64')),
      amountsRaw: amounts.map(String), minShareRaw: min.toString(),
      lamportsPerShare: r.lamportsPerShare, feeLamports: r.feeLamports, sizes: r.txs.map((t) => t.size),
    });
  } catch (e) {
    return fail(e);
  }
}
