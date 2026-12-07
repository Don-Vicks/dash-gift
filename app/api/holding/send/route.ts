import type { TransactionError } from '@solana/web3.js';
import type { HoldingSendRequest, HoldingSendResponse } from '@/lib/api-contract';
import { mapTxError, programIdsOf } from '@/lib/solana/claim';
import { buildHoldingSend } from '@/lib/solana/holding';
import { assertPubkey, fail, json, readJson } from '@/lib/solana/http';
import { getConnection } from '@/lib/solana/rpc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const b = await readJson<HoldingSendRequest>(req);
    if (!['wallet', 'link', 'exchange'].includes(b.mode)) throw new Error('mode must be wallet, link or exchange');
    const conn = getConnection();
    const r = await buildHoldingSend({ from: assertPubkey(b.from, 'from'), to: assertPubkey(b.to, 'to'), mode: b.mode }, { conn });
    let sim: HoldingSendResponse['sim'];
    if (b.simulate !== false) {
      const s = await conn.simulateTransaction(r.tx, { sigVerify: false, replaceRecentBlockhash: true });
      const m = mapTxError(s.value.err as TransactionError | null, programIdsOf(r.tx), s.value.logs ?? []);
      sim = { ok: !m, err: m?.err, unitsConsumed: s.value.unitsConsumed };
    }
    return json<HoldingSendResponse>({
      txBase64: r.txBase64, sizeBytes: r.sizeBytes, sweepLamports: r.sweepLamports,
      moved: r.moved.map((x) => ({ mint: x.mint, amountRaw: x.amountRaw.toString() })),
      swap: r.swap && { mint: r.swap.mint, inRaw: r.swap.inRaw.toString(), floorUsdcRaw: r.swap.floorUsdcRaw.toString(), expectedUsdcRaw: r.swap.expectedUsdcRaw.toString(), route: r.swap.route },
      sim,
    });
  } catch (e) {
    return fail(e);
  }
}
