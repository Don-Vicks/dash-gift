// On-chain reads for a gift key. Uses getAccountInfo only (some public RPCs 403 the token-balance methods).
import { PublicKey, type Connection } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import type { GiftState } from '@/lib/types';
import { USDC_MINT } from './constants';

export const USDC = new PublicKey(USDC_MINT);

/** Raw token amount (u64 at offset 64) of a token account, or null when it doesn't exist. Works for SPL and Token-2022. */
export function tokenAmountFromData(data: Uint8Array | null | undefined): bigint | null {
  if (!data || data.length < 72) return null;
  return new DataView(data.buffer, data.byteOffset).getBigUint64(64, true);
}

export async function getGiftState(conn: Connection, giftPubkey: string): Promise<GiftState & { usdcAtaLamports: number; usdcAtaExists: boolean }> {
  const gift = new PublicKey(giftPubkey);
  const ata = getAssociatedTokenAddressSync(USDC, gift, true);
  const [g, a] = await conn.getMultipleAccountsInfo([gift, ata]);
  const usdcRaw = tokenAmountFromData(a?.data) ?? 0n;
  const lamports = g?.lamports ?? 0;
  return {
    giftPubkey, usdcRaw, lamports,
    claimed: usdcRaw === 0n && lamports === 0,
    usdcAtaLamports: a?.lamports ?? 0,
    usdcAtaExists: !!a,
  };
}
