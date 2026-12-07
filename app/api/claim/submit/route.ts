import { VersionedTransaction } from '@solana/web3.js';
import type { ClaimSubmitRequest, ClaimSubmitResponse } from '@/lib/api-contract';
import { mapTxError, programIdsOf } from '@/lib/solana/claim';
import { fail, json, readJson } from '@/lib/solana/http';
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
    const bh = await conn.getLatestBlockhash();
    const conf = await conn.confirmTransaction({ signature, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: bh.lastValidBlockHeight }, 'confirmed');
    if (conf.value.err) {
      const m = mapTxError(conf.value.err, programIdsOf(tx));
      return json({ error: m?.err ?? 'transaction failed', code: m?.code ?? 'OTHER', signature }, 409);
    }
    // Receiver's gain: the largest positive token-balance change on an account the gift doesn't own.
    let receivedRaw: string | undefined;
    const t = await conn.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }).catch(() => null);
    if (t?.meta) {
      let best = 0n;
      for (const post of t.meta.postTokenBalances ?? []) {
        if (post.owner === payer) continue;
        const pre = (t.meta.preTokenBalances ?? []).find((p) => p.accountIndex === post.accountIndex);
        const d = BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? '0');
        if (d > best) best = d;
      }
      if (best > 0n) receivedRaw = best.toString();
    }
    return json<ClaimSubmitResponse>({ signature, confirmed: true, receivedRaw });
  } catch (e) {
    return fail(e);
  }
}
