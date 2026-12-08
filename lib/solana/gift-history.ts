// Why an empty gift key is empty. Separate from state.ts so state.ts doesn't import claim.ts (claim.ts imports state.ts).
import { PublicKey, type Connection } from '@solana/web3.js';
import type { GiftHistory } from '@/lib/api-contract';
import { parseMemo } from './claim';
import { splitRpcMemo } from './kept-since';

type SigInfo = { memo: string | null; err: unknown };

/** Why an empty gift key is empty, from its signatures alone (memos come back with them, so no tx fetch).
 *  No successful txs → never funded. A successful tx with a dash:v1 memo naming this key → opened. Anything else → taken back. */
export function classifyEmptyGift(giftPubkey: string, sigs: SigInfo[]): GiftHistory {
  const ok = sigs.filter((s) => !s.err);
  if (ok.length === 0) return 'never-funded';
  const opened = ok.some((s) => splitRpcMemo(s.memo).some((m) => parseMemo(m)?.giftPubkey === giftPubkey));
  return opened ? 'opened' : 'taken-back';
}

/** One getSignaturesForAddress call; only for keys already known to be empty. Undefined if the RPC fails. */
export async function getEmptyGiftHistory(conn: Connection, giftPubkey: string): Promise<GiftHistory | undefined> {
  try {
    const sigs = await conn.getSignaturesForAddress(new PublicKey(giftPubkey), { limit: 20 });
    return classifyEmptyGift(giftPubkey, sigs);
  } catch {
    return undefined;
  }
}
