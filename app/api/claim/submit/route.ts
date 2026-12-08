import { VersionedTransaction } from '@solana/web3.js';
import type { ClaimSubmitRequest, ClaimSubmitResponse } from '@/lib/api-contract';
import { mapTxError, programIdsOf } from '@/lib/solana/claim';
import { fail, json, readJson } from '@/lib/solana/http';
import { CONFIRM_WAIT_MS, receiverGain, withTimeout } from '@/lib/solana/landing';
import { getConnection } from '@/lib/solana/rpc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const b = await readJson<ClaimSubmitRequest>(req);
    if (typeof b.signedTxBase64 !== 'string') throw new Error('signedTxBase64 required');
    const tx = VersionedTransaction.deserialize(Buffer.from(b.signedTxBase64, 'base64'));
    const conn = getConnection();
    const payer = tx.message.staticAccountKeys[0].toBase58();
    let signature: string;
    try {
      signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
    } catch (e) {
      const logs = (e as { logs?: string[] }).logs ?? [];
      const m = /Custom":\s*6001|0x1771/.test(String(e)) || logs.some((l) => /0x1771/.test(l))
        ? { code: 'PRICE_MOVED' as const, err: 'The price moved, nothing was sent' }
        : mapTxError(String(e), programIdsOf(tx), logs);
      return json({ error: m?.err ?? String(e), code: m?.code ?? 'OTHER' }, 409);
    }
    // Confirm against this transaction's own expiry (sent by the browser from the plan), and never wait past the
    // route's time limit: a slow claim returns its signature (202) and the browser asks /api/claim/status.
    const lvh = Number.isSafeInteger(b.lastValidBlockHeight) && b.lastValidBlockHeight! > 0
      ? b.lastValidBlockHeight! : (await conn.getBlockHeight()) + 150;
    const stop = new AbortController();
    const conf = await withTimeout(
      conn.confirmTransaction({ signature, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: lvh, abortSignal: stop.signal }, 'confirmed'),
      CONFIRM_WAIT_MS, () => stop.abort(),
    );
    if (conf === 'timeout') return json<ClaimSubmitResponse>({ signature, confirmed: false }, 202);
    if (conf.value.err) {
      const m = mapTxError(conf.value.err, programIdsOf(tx));
      return json({ error: m?.err ?? 'transaction failed', code: m?.code ?? 'OTHER', signature }, 409);
    }
    const receivedRaw = await receiverGain(conn, signature, payer);
    return json<ClaimSubmitResponse>({ signature, confirmed: true, receivedRaw });
  } catch (e) {
    return fail(e);
  }
}
