// "Since you got it": find the claim that filled a kept-link key and read the CoinGecko price it promised.
// The claim tx carries `dash:v1:<giftPk>:<floorRaw>:<cgPriceUsd>:<cgTs>:<pool>`; getSignaturesForAddress returns
// each tx's memos (as "[len] text; [len] text"), so no transaction fetch is needed.
import { PublicKey, type Connection } from '@solana/web3.js';
import { parseMemo } from './claim';
import { getConnection } from './rpc';

export interface ClaimSince {
  signature: string;
  giftPubkey: string;
  priceUsd: number;   // CoinGecko price per UI token at quote time
  priceTs: number;    // unix seconds
  blockTime?: number;
}

/** The memos in one getSignaturesForAddress `memo` field. */
export function splitRpcMemo(field: string | null | undefined): string[] {
  if (!field) return [];
  return field.split(/;\s*(?=\[\d+\]\s)/).map((m) => m.replace(/^\[\d+\]\s*/, '').trim()).filter(Boolean);
}

/** Oldest dash:v1 claim memo among the key's recent txs (a kept key's first tx is the claim that filled it). */
export function pickClaimMemo(sigs: Array<{ signature: string; memo: string | null; err: unknown; blockTime?: number | null }>): ClaimSince | null {
  for (const s of [...sigs].reverse()) {
    if (s.err) continue;
    for (const m of splitRpcMemo(s.memo)) {
      const p = parseMemo(m);
      if (p) return { signature: s.signature, giftPubkey: p.giftPubkey, priceUsd: p.priceUsd, priceTs: p.priceTs, blockTime: s.blockTime ?? undefined };
    }
  }
  return null;
}

export async function findClaimSince(pubkey: string, conn: Connection = getConnection()): Promise<ClaimSince | null> {
  const sigs = await conn.getSignaturesForAddress(new PublicKey(pubkey), { limit: 50 });
  return pickClaimMemo(sigs);
}
