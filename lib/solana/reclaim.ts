// Sender takes back an unclaimed gift: gift key signs, USDC → `to`, close the gift's USDC ATA, sweep the gift to 0.
import { ComputeBudgetProgram, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type Connection } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { CU_PRICE_MICROLAMPORTS, TOKEN_ACCOUNT_RENT } from './constants';
import { ClaimError } from './claim';
import { USDC_DECIMALS } from './floor';
import { getConnection } from './rpc';
import { getGiftState, USDC } from './state';

const RECLAIM_CU = 60_000;

export async function buildReclaim(a: { giftPubkey: string; to: string }, conn: Connection = getConnection()) {
  const gift = new PublicKey(a.giftPubkey);
  const to = new PublicKey(a.to);
  const state = await getGiftState(conn, a.giftPubkey);
  if (state.lamports === 0 && state.usdcRaw === 0n) throw new ClaimError('EMPTY_GIFT', 'Nothing to reclaim: the gift was claimed or never funded');
  const giftAta = getAssociatedTokenAddressSync(USDC, gift, true);
  const toAta = getAssociatedTokenAddressSync(USDC, to, true);
  const toAtaExists = !!(await conn.getAccountInfo(toAta));
  const fee = 5000 + Math.ceil((RECLAIM_CU * CU_PRICE_MICROLAMPORTS) / 1e6);
  const rent = state.usdcAtaExists && !toAtaExists ? TOKEN_ACCOUNT_RENT : 0;
  const sweep = state.lamports - fee - rent;
  if (sweep < 0) throw new ClaimError('EMPTY_GIFT', 'The gift has too little SOL to pay its own fee');

  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: RECLAIM_CU }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
  ];
  if (state.usdcAtaExists) {
    ixs.push(createAssociatedTokenAccountIdempotentInstruction(gift, toAta, to, USDC));
    if (state.usdcRaw > 0n) ixs.push(createTransferCheckedInstruction(giftAta, USDC, toAta, gift, state.usdcRaw, USDC_DECIMALS));
    ixs.push(createCloseAccountInstruction(giftAta, to, gift));
  }
  ixs.push(SystemProgram.transfer({ fromPubkey: gift, toPubkey: to, lamports: sweep }));
  const { blockhash } = await conn.getLatestBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: gift, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  return { tx, txBase64: Buffer.from(tx.serialize()).toString('base64'), sweepLamports: sweep };
}
