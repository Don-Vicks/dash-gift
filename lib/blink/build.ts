// The Blink POST transaction: a "try the guarantee yourself" mini-Dash. The viewer's wallet signs and pays.
//   buys ~₦2,000 of the chosen pick from the viewer's own USDC through Jupiter, into the viewer's own ATA,
//   asserted by Lighthouse (≥ floor from the CoinGecko price), plus a `dash:blink:v1:<pick>:<floorRaw>` memo.
// Reuses lib/solana/claim.ts assembly with gift = receiver = the viewer (USDC stays in the viewer's account until swapped).
import { PublicKey, TransactionInstruction, ComputeBudgetProgram, AddressLookupTableAccount, type Connection } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import type { Pick } from '@/lib/types';
import { assembleClaimIxs, compileClaim, pickKind, ClaimError } from '@/lib/solana/claim';
import { CU_PRICE_MICROLAMPORTS, MEMO_PROGRAM, TX_SIZE_LIMIT, USDC_MINT, WSOL_MINT } from '@/lib/solana/constants';
import { computeFloorRaw, readMintFacts, rawToUi } from '@/lib/solana/floor';
import { getQuote, getSwapInstructions, routeLabel, toIx } from '@/lib/solana/jupiter';
import { IntegerOperator, assertTokenAmountIx } from '@/lib/solana/lighthouse';
import { findPick } from '@/lib/solana/picks';
import { tokenAmountFromData, USDC } from '@/lib/solana/state';
import { BLINK_NGN } from './actions';

export const blinkMemo = (pick: string, floorRaw: bigint) => `dash:blink:v1:${pick}:${floorRaw}`;

export interface BlinkDeps {
  conn: Connection;
  /** CoinGecko naira per USD. */
  ngnPerUsd: () => Promise<number>;
  priceUsd: (pick: Pick) => Promise<number>;
  loadAlts?: (addrs: string[]) => Promise<AddressLookupTableAccount[]>;
}

export interface BlinkTx { txBase64: string; sizeBytes: number; floorRaw: bigint; floorUi: number; usdcRaw: bigint; memo: string; route: string }

export async function buildBlinkTx(account: string, pickId: string, deps: BlinkDeps): Promise<BlinkTx> {
  const pick = findPick(pickId);
  if (!pick) throw new ClaimError('OTHER', `unknown pick ${pickId}`);
  const viewer = new PublicKey(account);
  const { conn } = deps;

  const ngnPerUsd = await deps.ngnPerUsd();
  const usdcRaw = BigInt(Math.round((BLINK_NGN / ngnPerUsd) * 1e6));
  const usdcAta = getAssociatedTokenAddressSync(USDC, viewer, true);
  const kind = pickKind(pick.mint);
  const mint = new PublicKey(pick.mint);

  const facts = kind === 'sol' ? null : await readMintFacts(conn, mint);
  const outAta = kind === 'sol'
    ? getAssociatedTokenAddressSync(new PublicKey(WSOL_MINT), viewer, true)
    : getAssociatedTokenAddressSync(mint, viewer, true, facts!.programId);
  const [usdcInfo, wsolInfo] = await conn.getMultipleAccountsInfo([usdcAta, kind === 'sol' ? outAta : usdcAta]);
  const held = tokenAmountFromData(usdcInfo?.data) ?? 0n;
  if (held < usdcRaw) {
    throw new ClaimError('EMPTY_GIFT', `Your wallet needs about ${(Number(usdcRaw) / 1e6).toFixed(2)} USDC for this try-it Dash (it holds ${(Number(held) / 1e6).toFixed(2)}).`);
  }

  const priceUsd = await deps.priceUsd(pick);
  const decimals = facts?.decimals ?? 9;
  const floorRaw = kind === 'usdc'
    ? usdcRaw
    : computeFloorRaw({ usdcRaw, priceUsd, decimals, multiplier: facts?.multiplier ?? 1 });
  if (floorRaw <= 0n) throw new ClaimError('OTHER', 'floor rounds to zero');
  const memo = blinkMemo(pick.id, floorRaw);

  const { blockhash } = await conn.getLatestBlockhash();
  const wsolRent = kind === 'sol' && !wsolInfo ? await conn.getMinimumBalanceForRentExemption(165) : 0;

  if (kind === 'usdc') {
    // Nothing to swap: the wallet proves it still holds the dollars, then memo. Keeps the same shape of tx.
    const ixs: TransactionInstruction[] = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 60_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
      assertTokenAmountIx({ tokenAccount: usdcAta, value: usdcRaw, op: IntegerOperator.GreaterThanOrEqual }),
      new TransactionInstruction({ programId: new PublicKey(MEMO_PROGRAM), keys: [], data: Buffer.from(memo, 'utf8') }),
    ];
    const { tx, size } = compileClaim(viewer, ixs, [], blockhash);
    if (size === null) throw new ClaimError('OVERSIZE', 'transaction too large');
    return { txBase64: Buffer.from(tx.serialize()).toString('base64'), sizeBytes: size, floorRaw, floorUi: Number(usdcRaw) / 1e6, usdcRaw, memo, route: 'No swap needed' };
  }

  let lastSize: number | null = null;
  for (const maxAccounts of [40, 28]) {
    const quote = await getQuote({ inputMint: USDC_MINT, outputMint: pick.mint, amount: usdcRaw, maxAccounts });
    const si = await getSwapInstructions({
      quote, userPublicKey: viewer.toBase58(), destinationTokenAccount: outAta.toBase58(), wrapAndUnwrapSol: false,
    });
    const alts = deps.loadAlts ? await deps.loadAlts(si.addressLookupTableAddresses ?? []) : [];
    const ixs = assembleClaimIxs({
      gift: viewer, receiver: viewer, kind, mint, tokenProgram: facts?.programId ?? new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
      decimals, usdcRaw, floorRaw, mode: 'delta',
      swap: { setup: (si.setupInstructions ?? []).map(toIx), swap: toIx(si.swapInstruction), cleanup: si.cleanupInstruction ? toIx(si.cleanupInstruction) : undefined },
      // SOL: the wSOL account is closed back to the viewer, so its rent returns with the output (unless it already existed).
      solExtras: kind === 'sol' ? BigInt(wsolInfo ? wsolInfo.lamports : wsolRent) : 0n,
      closeGiftUsdc: false, sweepLamports: 0, memo, cuPrice: CU_PRICE_MICROLAMPORTS,
    }).filter((ix) => !(ix.programId.equals(new PublicKey('11111111111111111111111111111111')) && ix.data.length === 12 && ix.data.readBigUInt64LE(4) === 0n)); // drop the 0-lamport self-sweep
    const { tx, size } = compileClaim(viewer, ixs, alts, blockhash);
    lastSize = size;
    if (size === null) continue;
    return {
      txBase64: Buffer.from(tx.serialize()).toString('base64'), sizeBytes: size, floorRaw,
      floorUi: rawToUi(floorRaw, decimals, facts?.multiplier ?? 1), usdcRaw, memo, route: routeLabel(quote),
    };
  }
  throw new ClaimError('OVERSIZE', `transaction does not fit in ${TX_SIZE_LIMIT} bytes (last ${lastSize ?? 'over limit'})`);
}
