// A claim the browser has signed and handed to /api/claim/submit, kept in this tab's sessionStorage until we know
// how it ended. The signature is worked out before sending, so a slow or dropped reply never leaves us guessing: we
// ask the chain about that exact signature before ever saying "nothing moved" or "already opened".
// Holds only public facts (signature, pick, the plan's numbers), never a key or seed.
import bs58 from 'bs58';
import { ApiError, claimStatus } from './api';
import { VersionedTransaction } from '@solana/web3.js';
import { decodeTx } from './tx';

export type PendingClaim = {
  signature: string;
  lastValidBlockHeight?: number;
  pickId: string;
  where: 'link' | 'phantom' | 'bank';
  exchange: string;
  floorNgn: number; priceTs: number;
  floorUi?: number;  // optional: claims remembered before this field existed lack it
  expectedOutRaw: string; expectedOutUi: number; expectedNgn: number;
};

const key = (giftPubkey: string) => `dash:claimsig:${giftPubkey}`;

export function rememberPending(giftPubkey: string, p: PendingClaim) {
  try { window.sessionStorage.setItem(key(giftPubkey), JSON.stringify(p)); } catch { /* storage blocked: memory only */ }
}
export function recallPending(giftPubkey: string): PendingClaim | null {
  try {
    const v = window.sessionStorage.getItem(key(giftPubkey));
    const p = v ? (JSON.parse(v) as PendingClaim) : null;
    return p && typeof p.signature === 'string' ? p : null;
  } catch { return null; }
}
export function forgetPending(giftPubkey: string) {
  try { window.sessionStorage.removeItem(key(giftPubkey)); } catch { /* ignore */ }
}

/** The transaction's signature (its id on chain), read from the signed bytes before they are sent. */
export function signatureOf(signedTxBase64: string): string {
  const tx = decodeTx(signedTxBase64);
  const sig = tx instanceof VersionedTransaction ? tx.signatures[0] : tx.signatures[0]?.signature;
  if (!sig) throw new Error('transaction is not signed');
  return bs58.encode(sig);
}

/** What the receipt shows: the measured gain when we have it, else the plan's expected amount. */
export function receiptFrom(p: Pick<PendingClaim, 'expectedOutRaw' | 'expectedOutUi' | 'expectedNgn'>, receivedRaw: string | undefined, decimals: number) {
  const outRaw = Number(p.expectedOutRaw) || 0;
  // UI per raw from the plan (includes the scaled-UI multiplier for xStocks).
  const uiPerRaw = outRaw > 0 ? p.expectedOutUi / outRaw : 1 / 10 ** decimals;
  const receivedUi = receivedRaw ? Number(receivedRaw) * uiPerRaw : p.expectedOutUi;
  const ngnPerUi = p.expectedOutUi > 0 ? p.expectedNgn / p.expectedOutUi : 0;
  return { receivedUi, receivedNgn: receivedUi * ngnPerUi };
}

/** It is still on its way: we couldn't see it land or run out in the time we waited. Not "nothing moved". */
export class StillLandingError extends Error {
  constructor() { super('STILL_LANDING'); this.name = 'StillLandingError'; }
}

/**
 * Ask about the signature every 2 s until it landed, failed or ran out of time on chain.
 * Landed: resolves with the receiver's gain. Failed: throws with the code (e.g. PRICE_MOVED) for errorWords.
 * Expired: throws ApiError 409 (nothing moved). Still unknown after maxMs: throws StillLandingError.
 */
export async function waitForLanding(p: Pick<PendingClaim, 'signature' | 'lastValidBlockHeight'>, maxMs = 90_000, everyMs = 2_000): Promise<{ signature: string; receivedRaw?: string }> {
  const until = Date.now() + maxMs;
  for (;;) {
    try {
      const s = await claimStatus(p.signature, p.lastValidBlockHeight);
      if (s.state === 'landed') return { signature: p.signature, receivedRaw: s.receivedRaw };
      if (s.state === 'failed') throw new ApiError(409, `${s.code ?? 'OTHER'}: ${s.error ?? 'transaction failed'}`);
      if (s.state === 'expired') throw new ApiError(409, 'EXPIRED: it ran out of time before it landed, nothing moved');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) throw e;
      // A dropped connection or a busy server: keep asking until the time runs out.
    }
    if (Date.now() + everyMs > until) throw new StillLandingError();
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

/** A failed submit that may still have reached the chain (anything but a clear "refused" 409). */
export function mayHaveLanded(e: unknown): boolean {
  return !(e instanceof ApiError && e.status === 409);
}
