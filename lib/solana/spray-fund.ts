// The sender's Spray funding: one wallet approval funds N share keys (USDC + SOL for each share's claim costs).
// Per share: create its USDC ATA (sender pays rent) → transferChecked USDC → SOL transfer. The envelope pubkey rides as a
// read-only extra key on the first SOL transfer of each tx, and a memo `dash:spray-fund:<start>:<N>` orders the txs.
// When N shares don't fit in 1,232 bytes the shares are split greedily across txs (2 for N = 10); the wallet signs them all.
import {
  ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction, type Connection,
} from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { CU_PRICE_MICROLAMPORTS, GIFT_SOL_LAMPORTS, MEMO_PROGRAM, TX_SIZE_LIMIT } from './constants';
import { USDC_DECIMALS } from './floor';
import { getConnection } from './rpc';
import { USDC } from './state';
import { buildFundMemo, SPRAY_MAX_SHARES } from './spray';

/**
 * Lean per-share SOL, for sprays where guests keep their share in a link: a Token-2022 ATA (~0.0021 SOL), the claim fee
 * and priority fee (~0.00001 SOL), and ≥ 0.0018 SOL left in the new link key for one later "send it on" or cash-out.
 */
export const SPRAY_LEAN_SOL_LAMPORTS = 4_000_000;
const CU_BASE = 10_000;
const CU_PER_SHARE = 34_000; // ATA create (idempotent) + transferChecked + system transfer, measured with margin

const MEMO_ID = new PublicKey(MEMO_PROGRAM);

export interface SprayShareFunding { pubkey: string; usdcRaw: bigint }

function shareIxs(sender: PublicKey, share: PublicKey, usdcRaw: bigint, lamports: number, reference?: PublicKey): TransactionInstruction[] {
  const from = getAssociatedTokenAddressSync(USDC, sender, true);
  const to = getAssociatedTokenAddressSync(USDC, share, true);
  const sol = SystemProgram.transfer({ fromPubkey: sender, toPubkey: share, lamports });
  if (reference) sol.keys.push({ pubkey: reference, isSigner: false, isWritable: false });
  return [
    createAssociatedTokenAccountIdempotentInstruction(sender, to, share, USDC),
    createTransferCheckedInstruction(from, USDC, to, sender, usdcRaw, USDC_DECIMALS),
    sol,
  ];
}

export function fundingIxs(a: { sender: PublicKey; envelope: PublicKey; shares: SprayShareFunding[]; start: number; total: number; lamportsPerShare: number }): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: CU_BASE + CU_PER_SHARE * a.shares.length }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
    new TransactionInstruction({ programId: MEMO_ID, keys: [], data: Buffer.from(buildFundMemo(a.start, a.total), 'utf8') }),
    ...a.shares.flatMap((s, k) => shareIxs(a.sender, new PublicKey(s.pubkey), s.usdcRaw, a.lamportsPerShare, k === 0 ? a.envelope : undefined)),
  ];
}

function compile(payer: PublicKey, ixs: TransactionInstruction[], blockhash: string): { tx: VersionedTransaction; size: number | null } {
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  try {
    const size = tx.serialize().length;
    return { tx, size: size <= TX_SIZE_LIMIT ? size : null };
  } catch {
    return { tx, size: null };
  }
}

export interface FundingTx { tx: VersionedTransaction; size: number; start: number; count: number }

/** Greedy split: as many shares per tx as fit in 1,232 bytes. Pure (blockhash passed in), so it is unit-tested. */
export function planFundingTxs(a: { sender: PublicKey; envelope: PublicKey; shares: SprayShareFunding[]; lamportsPerShare: number; blockhash: string }): FundingTx[] {
  if (a.shares.length < 1 || a.shares.length > SPRAY_MAX_SHARES) throw new Error(`shares must be 1..${SPRAY_MAX_SHARES}`);
  const out: FundingTx[] = [];
  let start = 0;
  while (start < a.shares.length) {
    let best: FundingTx | null = null;
    for (let count = 1; start + count <= a.shares.length; count++) {
      const ixs = fundingIxs({ ...a, shares: a.shares.slice(start, start + count), start, total: a.shares.length });
      const c = compile(a.sender, ixs, a.blockhash);
      if (c.size === null) break;
      best = { tx: c.tx, size: c.size, start, count };
    }
    if (!best) throw new Error('one share does not fit in a transaction');
    out.push(best);
    start += best.count;
  }
  return out;
}

export async function buildSprayFunding(
  a: { sender: string; envelope: string; shares: SprayShareFunding[]; lamportsPerShare?: number },
  conn: Connection = getConnection(),
) {
  const sender = new PublicKey(a.sender);
  const envelope = new PublicKey(a.envelope);
  const seen = new Set<string>([sender.toBase58(), envelope.toBase58()]);
  for (const s of a.shares) {
    if (seen.has(s.pubkey)) throw new Error('share keys must be distinct from each other, the sender and the envelope');
    seen.add(s.pubkey);
    if (s.usdcRaw <= 0n) throw new Error('every share needs a positive amount');
  }
  const lamportsPerShare = a.lamportsPerShare ?? GIFT_SOL_LAMPORTS;
  const { blockhash } = await conn.getLatestBlockhash();
  const txs = planFundingTxs({ sender, envelope, shares: a.shares, lamportsPerShare, blockhash });
  let feeLamports = 0;
  for (const t of txs) feeLamports += (await conn.getFeeForMessage(t.tx.message)).value ?? 5000 * 2;
  return { txs, feeLamports, lamportsPerShare };
}
