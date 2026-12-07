// The sender's funding transaction: create the gift's USDC ATA (sender pays), move the USDC, add GIFT_SOL_LAMPORTS.
import { ComputeBudgetProgram, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type Connection } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { CU_PRICE_MICROLAMPORTS, GIFT_SOL_LAMPORTS } from './constants';
import { USDC_DECIMALS } from './floor';
import { getConnection } from './rpc';
import { USDC } from './state';

export function sendInstructions(sender: PublicKey, gift: PublicKey, usdcRaw: bigint, giftLamports = GIFT_SOL_LAMPORTS) {
  const from = getAssociatedTokenAddressSync(USDC, sender, true);
  const to = getAssociatedTokenAddressSync(USDC, gift, true);
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 60_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
    createAssociatedTokenAccountIdempotentInstruction(sender, to, gift, USDC),
    createTransferCheckedInstruction(from, USDC, to, sender, usdcRaw, USDC_DECIMALS),
    SystemProgram.transfer({ fromPubkey: sender, toPubkey: gift, lamports: giftLamports }),
  ];
}

export async function buildSendTx(a: { sender: string; giftPubkey: string; usdcRaw: bigint }, conn: Connection = getConnection()) {
  if (a.usdcRaw <= 0n) throw new Error('amount must be > 0');
  const sender = new PublicKey(a.sender);
  const gift = new PublicKey(a.giftPubkey);
  if (sender.equals(gift)) throw new Error('gift key must differ from the sender');
  const { blockhash } = await conn.getLatestBlockhash();
  const msg = new TransactionMessage({ payerKey: sender, recentBlockhash: blockhash, instructions: sendInstructions(sender, gift, a.usdcRaw) }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  const fee = (await conn.getFeeForMessage(msg)).value ?? 5000;
  return { tx, txBase64: Buffer.from(tx.serialize()).toString('base64'), feeLamports: fee };
}
