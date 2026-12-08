// The claim transaction, signed and paid for by the gift key:
//   compute budget → receiver ATA (idempotent, mint's own program) → Lighthouse memoryWrite → Jupiter swap into the
//   receiver ATA → assertAccountDelta (≥ floorRaw) → memoryClose → close the gift's USDC ATA → sweep the gift to 0 → memo.
// Ported from data/notes/dash-preflight/preflight.mjs (mainnet-verified 7 Dec 2026).
import {
  AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction,
  TransactionMessage, VersionedTransaction, type Connection, type TransactionError,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { ClaimPlan, ClaimRequest, SimResult } from '@/lib/types';
import {
  CU_HEADROOM, CU_LIMIT, CU_PRICE_MICROLAMPORTS, CU_SIM_LIMIT, JUPITER_SLIPPAGE_EXCEEDED, JUPITER_V6_PROGRAM,
  LIGHTHOUSE_ASSERTION_FAILED, MEMO_PROGRAM, RENT_EXEMPT_SYSTEM_MIN, TX_SIZE_LIMIT, USDC_MINT, WSOL_MINT,
} from './constants';
import { computeFloorRaw, rawToUi, readMintFacts, USDC_DECIMALS } from './floor';
import { firstPool, getQuote, getSwapInstructions, routeLabel, toIx, type JupQuote } from './jupiter';
import {
  IntegerOperator, LH_PROGRAM_ID, assertAccountDeltaIx, assertTokenAmountIx, memoryCloseIx, memoryPda, memoryWriteIx,
} from './lighthouse';
import { assertWalletAddress } from './address';
import { getConnection } from './rpc';
import { getGiftState, tokenAmountFromData, USDC } from './state';

export type SimCode = NonNullable<SimResult['code']>;
/** PRICE_STALE: a real claim or cash-out refused because CoinGecko's price is a saved snapshot or too old.
 *  BAD_ADDRESS: the destination is a token account or a program, so money sent there would be stuck (lib/solana/address.ts). */
export type ClaimCode = SimCode | 'PRICE_STALE' | 'BAD_ADDRESS';
export class ClaimError extends Error {
  constructor(public code: ClaimCode, message: string) { super(message); this.name = 'ClaimError'; }
}

/** Lamports a stand-in simulation sweeps (the stand-in wallet is not a real gift, so it can't end at 0). */
const STANDIN_SWEEP = 1_000_000;
const MEMO_ID = new PublicKey(MEMO_PROGRAM);
const JUP_V6_ID = new PublicKey(JUPITER_V6_PROGRAM);
const WSOL = new PublicKey(WSOL_MINT);

export type PickKind = 'usdc' | 'sol' | 'token';
export const pickKind = (mint: string): PickKind => (mint === USDC_MINT ? 'usdc' : mint === WSOL_MINT ? 'sol' : 'token');

export const buildMemo = (a: { giftPubkey: string; floorRaw: bigint; priceUsd: number; priceTs: number; poolAddress: string }) =>
  `dash:v1:${a.giftPubkey}:${a.floorRaw}:${a.priceUsd}:${a.priceTs}:${a.poolAddress}`;

export function parseMemo(memo: string): { giftPubkey: string; floorRaw: bigint; priceUsd: number; priceTs: number; poolAddress: string } | null {
  const m = memo.match(/^dash:v1:([1-9A-HJ-NP-Za-km-z]{32,44}):(\d+):([\d.eE+-]+):(\d+):([1-9A-HJ-NP-Za-km-z]*)$/);
  if (!m) return null;
  return { giftPubkey: m[1], floorRaw: BigInt(m[2]), priceUsd: Number(m[3]), priceTs: Number(m[4]), poolAddress: m[5] };
}

// ---------------------------------------------------------------- pure assembly (unit-tested)
export interface SwapIxs { setup: TransactionInstruction[]; swap: TransactionInstruction; cleanup?: TransactionInstruction }
export interface AssembleArgs {
  gift: PublicKey; receiver: PublicKey; kind: PickKind;
  mint: PublicKey; tokenProgram: PublicKey; decimals: number;
  usdcRaw: bigint; floorRaw: bigint; mode: 'delta' | 'abs';
  swap?: SwapIxs;
  /** abs mode: receiver ATA amount before the claim. */
  absPreRaw?: bigint;
  /** sol: lamports reaching the receiver besides the swap (wSOL ATA rent/balance + closed USDC ATA). */
  solExtras?: bigint;
  closeGiftUsdc: boolean;
  sweepLamports: number;
  memo: string;
  /** Second memo after the dash:v1 one (Spray: `dash:spray:<envelope>:<i>:<name>`). */
  extraMemo?: string;
  cuPrice?: number;
  /** Compute unit limit; defaults to CU_LIMIT. */
  cuLimit?: number;
}

/** The limit a claim asks for after a sizing simulation: what it used plus headroom, within [CU_LIMIT, CU_SIM_LIMIT]. */
export function cuLimitFor(unitsConsumed: number | undefined): number {
  if (!unitsConsumed) return CU_SIM_LIMIT;
  return Math.min(CU_SIM_LIMIT, Math.max(CU_LIMIT, Math.ceil(unitsConsumed * CU_HEADROOM)));
}

const memoIxs = (a: Pick<AssembleArgs, 'memo' | 'extraMemo'>): TransactionInstruction[] =>
  [a.memo, ...(a.extraMemo ? [a.extraMemo] : [])].map((m) => new TransactionInstruction({ programId: MEMO_ID, keys: [], data: Buffer.from(m, 'utf8') }));

/** Account whose change the claim asserts. */
export function watchAccount(a: Pick<AssembleArgs, 'kind' | 'mint' | 'receiver' | 'tokenProgram'>): PublicKey {
  if (a.kind === 'sol') return a.receiver;
  return getAssociatedTokenAddressSync(a.mint, a.receiver, true, a.tokenProgram);
}

export function assembleClaimIxs(a: AssembleArgs): TransactionInstruction[] {
  const [memory, bump] = memoryPda(a.gift);
  const giftUsdcAta = getAssociatedTokenAddressSync(USDC, a.gift, true);
  const ixs: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: a.cuLimit ?? CU_LIMIT }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: a.cuPrice ?? CU_PRICE_MICROLAMPORTS }),
  ];
  const tail = (): TransactionInstruction[] => [
    ...(a.closeGiftUsdc ? [createCloseAccountInstruction(giftUsdcAta, a.receiver, a.gift)] : []),
    SystemProgram.transfer({ fromPubkey: a.gift, toPubkey: a.receiver, lamports: a.sweepLamports }),
    ...memoIxs(a),
  ];

  if (a.kind === 'sol') {
    if (!a.swap) throw new Error('SOL pick needs a swap');
    const giftWsol = getAssociatedTokenAddressSync(WSOL, a.gift, true);
    ixs.push(
      createAssociatedTokenAccountIdempotentInstruction(a.gift, giftWsol, a.gift, WSOL),
      ...a.swap.setup,
      memoryWriteIx({ payer: a.gift, memory, bump, source: a.receiver, writeType: { kind: 'Lamports' } }),
      a.swap.swap,
      ...(a.swap.cleanup ? [a.swap.cleanup] : []),
      createCloseAccountInstruction(giftWsol, a.receiver, a.gift), // unwraps: every lamport of the wSOL account → receiver
      ...(a.closeGiftUsdc ? [createCloseAccountInstruction(giftUsdcAta, a.receiver, a.gift)] : []),
      assertAccountDeltaIx({ memory, target: a.receiver, assertion: { kind: 'Lamports', aOffset: 0, value: a.floorRaw + (a.solExtras ?? 0n), op: IntegerOperator.GreaterThanOrEqual } }),
      memoryCloseIx({ payer: a.gift, memory, bump }),
      SystemProgram.transfer({ fromPubkey: a.gift, toPubkey: a.receiver, lamports: a.sweepLamports }),
      ...memoIxs(a),
    );
    return ixs;
  }

  const ata = getAssociatedTokenAddressSync(a.mint, a.receiver, true, a.tokenProgram);
  ixs.push(createAssociatedTokenAccountIdempotentInstruction(a.gift, ata, a.receiver, a.mint, a.tokenProgram));
  const write = memoryWriteIx({ payer: a.gift, memory, bump, source: ata, writeType: { kind: 'AccountData', offset: 64, length: 8 } });
  const delta = assertAccountDeltaIx({ memory, target: ata, assertion: { kind: 'DataU64', aOffset: 0, bOffset: 64, value: a.floorRaw, op: IntegerOperator.GreaterThanOrEqual } });
  const close = memoryCloseIx({ payer: a.gift, memory, bump });

  if (a.kind === 'usdc') {
    ixs.push(write, createTransferCheckedInstruction(giftUsdcAta, USDC, ata, a.gift, a.usdcRaw, USDC_DECIMALS), delta, close, ...tail());
    return ixs;
  }
  if (!a.swap) throw new Error('token pick needs a swap');
  ixs.push(...a.swap.setup);
  if (a.mode === 'delta') {
    ixs.push(write, a.swap.swap, ...(a.swap.cleanup ? [a.swap.cleanup] : []), delta, close);
  } else {
    ixs.push(a.swap.swap, ...(a.swap.cleanup ? [a.swap.cleanup] : []),
      assertTokenAmountIx({ tokenAccount: ata, value: (a.absPreRaw ?? 0n) + a.floorRaw, op: IntegerOperator.GreaterThanOrEqual }));
  }
  ixs.push(...tail());
  return ixs;
}

/** Compile to v0; returns null size when it can't serialise (over 1,232 bytes). */
export function compileClaim(payer: PublicKey, ixs: TransactionInstruction[], alts: AddressLookupTableAccount[], blockhash: string): { tx: VersionedTransaction; size: number | null } {
  const msg = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(alts);
  const tx = new VersionedTransaction(msg);
  try {
    const size = tx.serialize().length;
    return { tx, size: size <= TX_SIZE_LIMIT ? size : null };
  } catch {
    return { tx, size: null };
  }
}

// ---------------------------------------------------------------- network build
const altCache = new Map<string, AddressLookupTableAccount>();
async function loadAlts(conn: Connection, addrs: string[] = []): Promise<AddressLookupTableAccount[]> {
  const out: AddressLookupTableAccount[] = [];
  for (const a of addrs) {
    let alt = altCache.get(a);
    if (!alt) {
      const r = await conn.getAddressLookupTable(new PublicKey(a));
      if (!r.value) continue;
      alt = r.value;
      altCache.set(a, alt);
    }
    out.push(alt);
  }
  return out;
}

export interface BuildOpts {
  conn?: Connection;
  /** Simulation stand-in (a wallet that is not a gift): keep its USDC ATA open and sweep a nominal amount. */
  standIn?: boolean;
  /** Multiply floorRaw (attack: 1.05 = demand 5% more than the CoinGecko promise). */
  floorBump?: number;
  /** CoinGecko top pool for the memo; defaults to the first Jupiter pool. */
  poolAddress?: string;
  /** Build even for an empty gift (attack double-claim). */
  skipGiftCheck?: boolean;
  nowSec?: number;
  /** Second memo (Spray guest tag). Dropped, not the claim, if it is the only thing that doesn't fit. */
  extraMemo?: string;
}

export interface BuiltClaim extends ClaimPlan {
  tx: VersionedTransaction;
  mode: 'delta' | 'abs';
  kind: PickKind;
  decimals: number;
  multiplier: number;
  usdcRaw: bigint;
  sweepLamports: number;
  /** SOL pick: lamports reaching the receiver besides the swap output and the sweep. */
  extrasLamports: bigint;
  /** besidesRaw: what reaches the watch account besides the swap (SOL pick: the wSOL account's lamports, the closed
   *  USDC account's rent and the sweep). simulateClaim takes it off, so receivedRaw is the swap output alone. */
  watch: { account: PublicKey; kind: 'token' | 'lamports'; preRaw: bigint; besidesRaw?: bigint };
  quote?: JupQuote;
  /** The second memo, when it fit. */
  extraMemo?: string;
  /** Last block height at which this transaction's blockhash is valid: after it, the claim can never land. */
  lastValidBlockHeight: number;
}

export async function buildClaim(req: ClaimRequest, opts: BuildOpts = {}): Promise<BuiltClaim> {
  const conn = opts.conn ?? getConnection();
  const gift = new PublicKey(req.giftPubkey);
  const receiver = new PublicKey(req.receiver);
  if (gift.equals(receiver)) throw new ClaimError('OTHER', 'receiver must differ from the gift key');
  await assertWalletAddress(conn, receiver); // every path, SOL included: a token account or program would strand it
  const kind = pickKind(req.pick.mint);
  const mint = new PublicKey(req.pick.mint);

  const state = await getGiftState(conn, req.giftPubkey);
  let usdcRaw = req.usdcRaw;
  if (opts.standIn) {
    if (state.usdcRaw < usdcRaw) throw new ClaimError('OTHER', 'stand-in wallet holds too little USDC');
  } else if (!opts.skipGiftCheck) {
    if (state.usdcRaw === 0n || state.lamports === 0) throw new ClaimError('EMPTY_GIFT', 'This gift is empty: already claimed or never funded');
    usdcRaw = state.usdcRaw; // the whole gift, so its USDC account can close
  }
  if (usdcRaw <= 0n) throw new ClaimError('EMPTY_GIFT', 'nothing to claim');

  const facts = kind === 'sol'
    ? { programId: TOKEN_PROGRAM_ID, decimals: 9, multiplier: 1 }
    : await readMintFacts(conn, mint, opts.nowSec);
  let floorRaw = kind === 'usdc'
    ? usdcRaw
    : computeFloorRaw({ usdcRaw, priceUsd: req.priceUsd, decimals: facts.decimals, multiplier: facts.multiplier, tolerancePct: req.tolerancePct });
  if (opts.floorBump) floorRaw = BigInt(Math.floor(Number(floorRaw) * opts.floorBump));
  if (floorRaw <= 0n) throw new ClaimError('OTHER', 'floor rounds to zero');

  const closeGiftUsdc = !opts.standIn;
  const watch = watchAccount({ kind, mint, receiver, tokenProgram: facts.programId });
  const giftWsol = getAssociatedTokenAddressSync(WSOL, gift, true);
  const [watchInfo, receiverInfo, wsolInfo] = await conn.getMultipleAccountsInfo([watch, receiver, giftWsol]);
  const preRaw = kind === 'sol' ? BigInt(watchInfo?.lamports ?? 0) : (tokenAmountFromData(watchInfo?.data) ?? 0n);
  const solExtras = kind === 'sol'
    ? BigInt(wsolInfo ? wsolInfo.lamports : await conn.getMinimumBalanceForRentExemption(165)) + BigInt(closeGiftUsdc ? state.usdcAtaLamports : 0)
    : 0n;

  const attempts: Array<{ mode: 'delta' | 'abs'; maxAccounts: number }> =
    kind === 'usdc' ? [{ mode: 'delta', maxAccounts: 0 }]
    : kind === 'sol' ? [{ mode: 'delta', maxAccounts: 40 }, { mode: 'delta', maxAccounts: 28 }]
    : req.mode === 'abs' ? [{ mode: 'abs', maxAccounts: 40 }, { mode: 'abs', maxAccounts: 28 }]
    : [{ mode: 'delta', maxAccounts: 40 }, { mode: 'delta', maxAccounts: 28 }, { mode: 'delta', maxAccounts: 20 }, { mode: 'abs', maxAccounts: 28 }];

  let lastSize: number | null = null;
  let computeFailed = false;
  for (const at of attempts) {
    let quote: JupQuote | undefined;
    let swap: SwapIxs | undefined;
    let alts: AddressLookupTableAccount[] = [];
    if (kind !== 'usdc') {
      quote = await getQuote({ inputMint: USDC_MINT, outputMint: req.pick.mint, amount: usdcRaw, maxAccounts: at.maxAccounts });
      const si = await getSwapInstructions({
        quote, userPublicKey: gift.toBase58(),
        destinationTokenAccount: (kind === 'sol' ? giftWsol : watch).toBase58(), wrapAndUnwrapSol: false,
      });
      swap = { setup: (si.setupInstructions ?? []).map(toIx), swap: toIx(si.swapInstruction), cleanup: si.cleanupInstruction ? toIx(si.cleanupInstruction) : undefined };
      alts = await loadAlts(conn, si.addressLookupTableAddresses);
    }
    const memo = buildMemo({ giftPubkey: gift.toBase58(), floorRaw, priceUsd: req.priceUsd, priceTs: req.priceTs, poolAddress: opts.poolAddress ?? (quote ? firstPool(quote) : '') });
    const args: AssembleArgs = {
      gift, receiver, kind, mint, tokenProgram: facts.programId, decimals: facts.decimals, usdcRaw, floorRaw, mode: at.mode,
      swap, absPreRaw: preRaw, solExtras, closeGiftUsdc, memo, extraMemo: opts.extraMemo, sweepLamports: opts.standIn ? STANDIN_SWEEP : 0,
      cuLimit: kind === 'usdc' ? CU_LIMIT : CU_SIM_LIMIT,
    };
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
    let built = compileClaim(gift, assembleClaimIxs(args), alts, blockhash);
    if (built.size === null && args.extraMemo && at === attempts[attempts.length - 1]) {
      args.extraMemo = undefined; // last attempt: the claim matters more than the name on the party screen
      built = compileClaim(gift, assembleClaimIxs(args), alts, blockhash);
    }
    lastSize = built.size;
    if (built.size === null) continue;

    // Compute: swap routes vary (a 2-hop gold route can pass 300k CU). Simulate at CU_SIM_LIMIT, then ask for what it
    // used plus headroom. A route too heavy even then: try the next, lighter route. This runs before the sweep, which
    // reads the gift's balance after fees, so the fee is final by then.
    if (kind !== 'usdc') {
      const sizing = await conn.simulateTransaction(built.tx, { sigVerify: false, replaceRecentBlockhash: true });
      const failed = mapTxError(sizing.value.err as TransactionError | null, programIdsOf(built.tx), sizing.value.logs ?? []);
      if (failed?.code === 'COMPUTE') { computeFailed = true; continue; }
      // Any other failure: keep the high limit so the final simulation reports the real reason.
      if (!failed) {
        args.cuLimit = cuLimitFor(sizing.value.unitsConsumed);
        built = compileClaim(gift, assembleClaimIxs(args), alts, blockhash);
        if (built.size === null) continue;
      }
    }

    // Sweep: simulate with a 0 sweep, read the gift's post balance (fees already taken), then sweep exactly that.
    if (!opts.standIn) {
      const sim = await conn.simulateTransaction(built.tx, {
        sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [gift.toBase58()] },
      });
      if (!sim.value.err) {
        args.sweepLamports = sim.value.accounts?.[0]?.lamports ?? 0;
        const incoming = args.sweepLamports + (closeGiftUsdc ? state.usdcAtaLamports : 0);
        if (!receiverInfo && incoming > 0 && incoming < RENT_EXEMPT_SYSTEM_MIN) {
          throw new ClaimError('OTHER', `sweep ${incoming} lamports is below the rent minimum for a new account`);
        }
        built = compileClaim(gift, assembleClaimIxs(args), alts, blockhash);
        if (built.size === null) continue;
      }
    }

    return {
      tx: built.tx, mode: at.mode, kind, decimals: facts.decimals, multiplier: facts.multiplier, usdcRaw,
      sweepLamports: args.sweepLamports, extrasLamports: solExtras, quote,
      watch: {
        account: watch, kind: kind === 'sol' ? 'lamports' : 'token', preRaw,
        // A stand-in's wSOL account already holds SOL, and closing it hands all of it to the receiver: count only the swap.
        besidesRaw: kind === 'sol' ? solExtras + BigInt(args.sweepLamports) : 0n,
      },
      floorRaw, floorUi: rawToUi(floorRaw, facts.decimals, facts.multiplier),
      expectedOutRaw: quote ? BigInt(quote.outAmount) : usdcRaw,
      route: quote ? routeLabel(quote) : 'Direct transfer',
      sizeBytes: built.size, memo, extraMemo: args.extraMemo, lastValidBlockHeight,
      txBase64: Buffer.from(built.tx.serialize()).toString('base64'),
    };
  }
  if (computeFailed) throw new ClaimError('COMPUTE', 'Every swap route for this coin needs more compute than one transaction allows');
  throw new ClaimError('OVERSIZE', `claim transaction does not fit in ${TX_SIZE_LIMIT} bytes (last ${lastSize ?? 'over limit'})`);
}

// ---------------------------------------------------------------- simulation + error mapping
export function mapTxError(err: TransactionError | string | null | undefined, programIds: PublicKey[] = [], logs: string[] = []): { code: SimCode; err: string } | null {
  if (!err) return null;
  const text = typeof err === 'string' ? err : JSON.stringify(err);
  if (typeof err === 'object' && err && 'InstructionError' in err) {
    const [idx, e] = (err as { InstructionError: [number, unknown] }).InstructionError;
    const custom = typeof e === 'object' && e && 'Custom' in e ? (e as { Custom: number }).Custom : undefined;
    const prog = programIds[idx];
    if (custom === LIGHTHOUSE_ASSERTION_FAILED && (!prog || prog.equals(LH_PROGRAM_ID))) {
      return { code: 'PRICE_MOVED', err: 'The price moved, nothing was sent (Lighthouse 0x1771)' };
    }
    if (custom === JUPITER_SLIPPAGE_EXCEEDED && prog?.equals(JUP_V6_ID)) {
      return { code: 'PRICE_MOVED', err: 'The price moved, nothing was sent (Jupiter slippage 0x1771)' };
    }
    if (e === 'ComputationalBudgetExceeded') return { code: 'COMPUTE', err: 'The swap route ran out of compute, nothing was sent' };
  }
  // A program that runs out of compute fails as ProgramFailedToComplete; the logs say why.
  if (logs.some((l) => /exceeded CUs meter|computational budget exceeded/i.test(l))) {
    return { code: 'COMPUTE', err: 'The swap route ran out of compute, nothing was sent' };
  }
  if (/AccountNotFound|InsufficientFundsForFee|InvalidAccountForFee|ProgramAccountNotFound/.test(text)) return { code: 'EMPTY_GIFT', err: 'This gift is empty: already claimed or never funded' };
  if (logs.some((l) => /insufficient funds/i.test(l))) return { code: 'EMPTY_GIFT', err: 'This gift has no funds left' };
  return { code: 'OTHER', err: text };
}

export function programIdsOf(tx: VersionedTransaction): PublicKey[] {
  const keys = tx.message.staticAccountKeys;
  return tx.message.compiledInstructions.map((ix) => keys[ix.programIdIndex]);
}

export async function simulateClaim(built: Pick<BuiltClaim, 'tx' | 'watch'>, conn: Connection = getConnection()): Promise<SimResult> {
  // The gift key pays the fee, so it is the first static key. Watch account stays at index 0.
  const gift = built.tx.message.staticAccountKeys[0];
  const giftUsdcAta = getAssociatedTokenAddressSync(USDC, gift, true);
  const r = await conn.simulateTransaction(built.tx, {
    sigVerify: false, replaceRecentBlockhash: true,
    accounts: { encoding: 'base64', addresses: [built.watch.account.toBase58(), gift.toBase58(), giftUsdcAta.toBase58()] },
  });
  const v = r.value;
  const logs = v.logs ?? [];
  const mapped = mapTxError(v.err as TransactionError | null, programIdsOf(built.tx), logs);
  if (mapped) return { ok: false, code: mapped.code, err: mapped.err, unitsConsumed: v.unitsConsumed, logs };
  const post = v.accounts?.[0];
  let postRaw = 0n;
  if (post) {
    postRaw = built.watch.kind === 'lamports'
      ? BigInt(post.lamports)
      : (tokenAmountFromData(Buffer.from(post.data[0], 'base64')) ?? 0n);
  }
  // What the simulation says is left on the gift key afterwards. A closed account comes back null: that is 0.
  const giftPost = v.accounts?.[1];
  const giftUsdcPost = v.accounts?.[2];
  return {
    ok: true, unitsConsumed: v.unitsConsumed, receivedRaw: postRaw - built.watch.preRaw - (built.watch.besidesRaw ?? 0n), logs,
    giftPostLamports: giftPost ? giftPost.lamports : 0,
    giftPostUsdcRaw: giftUsdcPost ? (tokenAmountFromData(Buffer.from(giftUsdcPost.data[0], 'base64')) ?? 0n) : 0n,
  };
}
