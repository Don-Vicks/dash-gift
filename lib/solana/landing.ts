// Did a sent claim land? Shared by /api/claim/submit (after confirming) and /api/claim/status (the browser asks again).
import type { Connection, TransactionError } from '@solana/web3.js';
import type { ClaimStatusResponse } from '@/lib/api-contract';
import { mapTxError } from './claim';

/** How long /api/claim/submit waits for a confirmation before it hands the signature back (route maxDuration is 60 s). */
export const CONFIRM_WAIT_MS = 40_000;

/** Receiver's gain: the largest positive token-balance change on an account the fee payer (the gift) doesn't own. */
export async function receiverGain(conn: Connection, signature: string, payer?: string): Promise<string | undefined> {
  const t = await conn.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' }).catch(() => null);
  if (!t?.meta) return undefined;
  const feePayer = payer ?? t.transaction.message.staticAccountKeys[0]?.toBase58();
  let best = 0n;
  for (const post of t.meta.postTokenBalances ?? []) {
    if (post.owner === feePayer) continue;
    const pre = (t.meta.preTokenBalances ?? []).find((p) => p.accountIndex === post.accountIndex);
    const d = BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? '0');
    if (d > best) best = d;
  }
  return best > 0n ? best.toString() : undefined;
}

/**
 * One look at a sent claim. Block height is read before the status: a claim that landed in a block at or under
 * lastValidBlockHeight shows up as at least "processed" by then, so "no trace and past the height" means it never will.
 */
export async function claimStatus(conn: Connection, signature: string, lastValidBlockHeight?: number): Promise<ClaimStatusResponse> {
  const height = lastValidBlockHeight ? await conn.getBlockHeight('confirmed') : undefined;
  const st = (await conn.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
  if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) {
    if (st.err) {
      const m = mapTxError(st.err as TransactionError);
      return { state: 'failed', code: m?.code ?? 'OTHER', error: m?.err ?? 'transaction failed' };
    }
    return { state: 'landed', receivedRaw: await receiverGain(conn, signature) };
  }
  if (!st && lastValidBlockHeight && height !== undefined && height > lastValidBlockHeight) return { state: 'expired' };
  return { state: 'pending' };
}

/** Resolves with the promise's value, or with 'timeout' after ms (calling onTimeout first). */
export function withTimeout<T>(p: Promise<T>, ms: number, onTimeout?: () => void): Promise<T | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => { onTimeout?.(); resolve('timeout'); }, ms); });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}
