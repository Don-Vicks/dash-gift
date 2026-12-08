// Kept links (/k/<pk>#<seed>): what a kept-link key holds, priced in naira by CoinGecko, and the tx that moves it all out.
//   read: SOL + every SPL / Token-2022 token account of the key (amount, decimals, scaled-UI multiplier) → getPickQuote.
//   send: the kept key signs and pays.
//     wallet / link ("send it on"): move every token as-is (dest ATA idempotent, transferChecked, close the source ATA),
//       then sweep the SOL so the kept key ends at exactly 0 lamports (simulate with a 0 sweep, read the post balance).
//     exchange (cash out): an exchange's USDC (Solana) deposit address takes USDC only, so every priced non-USDC coin
//       is swapped to USDC by Jupiter straight into the exchange's USDC ATA, one tx per coin, each with the claim's
//       Lighthouse delta check (≥ CoinGecko price × (1 − 1.5%)) on that ATA. The last tx sends the key's USDC on and
//       sells the leftover SOL beyond fees and rent (SOL itself would not be credited by an exchange). Unpriced coins
//       stay in the link (no floor to promise).
import {
  AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, type Connection,
} from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { Pick, PickQuote } from '@/lib/types';
import { assertWalletAddress } from './address';
import { ClaimError, compileClaim } from './claim';
import { CU_PRICE_MICROLAMPORTS, DEFAULT_TOLERANCE_PCT, RENT_EXEMPT_SYSTEM_MIN, TOKEN_ACCOUNT_RENT, USDC_MINT, WSOL_MINT } from './constants';
import { computeFloorRaw, mintFactsFromAccount, rawToUi } from './floor';
import { getQuote, getSwapInstructions, routeLabel, toIx } from './jupiter';
import { IntegerOperator, assertAccountDeltaIx, memoryCloseIx, memoryPda, memoryWriteIx } from './lighthouse';
import { assertLiveQuote, findPick } from './picks';
import { getConnection } from './rpc';
import { USDC } from './state';

export interface HeldToken {
  mint: string; tokenAccount: string; tokenProgram: 'spl' | 'token-2022';
  amountRaw: bigint; decimals: number; multiplier: number; uiAmount: number;
  pick?: Pick; priceUsd?: number; priceNgn?: number; valueNgn?: number;
}
export interface Holding {
  pubkey: string; lamports: number; solUi: number; solNgn?: number;
  tokens: HeldToken[]; totalNgn: number; priceSource: 'coingecko' | 'fixture' | 'none'; ts: number;
}

async function quoteFor(id: string): Promise<PickQuote | undefined> {
  try {
    const { getPickQuote } = await import('@/lib/coingecko/quotes');
    const q = await getPickQuote(id);
    return q.priceUsd > 0 ? q : undefined;
  } catch {
    return undefined;
  }
}

async function tokenAccounts(conn: Connection, owner: PublicKey) {
  const [a, b] = await Promise.all([
    conn.getTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    conn.getTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }),
  ]);
  return [...a.value, ...b.value].map((x) => ({
    address: x.pubkey,
    program: x.account.owner,
    mint: new PublicKey(x.account.data.subarray(0, 32)),
    amount: new DataView(x.account.data.buffer, x.account.data.byteOffset).getBigUint64(64, true),
  }));
}

export async function getHolding(pubkey: string, conn: Connection = getConnection(), opts: { mints?: string[] } = {}): Promise<Holding> {
  const owner = new PublicKey(pubkey);
  const [info, accts] = await Promise.all([conn.getAccountInfo(owner), tokenAccounts(conn, owner)]);
  const lamports = info?.lamports ?? 0;
  const mine = accts.filter((a) => !opts.mints || opts.mints.includes(a.mint.toBase58()));
  // RPCs cap getMultipleAccounts at 100 keys; busy wallets hold more mints than that.
  const mintKeys = mine.map((a) => a.mint);
  const chunks: PublicKey[][] = [];
  for (let i = 0; i < mintKeys.length; i += 100) chunks.push(mintKeys.slice(i, i + 100));
  const mintInfos = (await Promise.all(chunks.map((c) => conn.getMultipleAccountsInfo(c)))).flat();
  const tokens: HeldToken[] = [];
  for (let k = 0; k < mine.length; k++) {
    const a = mine[k];
    const mi = mintInfos[k];
    if (!mi) continue;
    const f = mintFactsFromAccount(a.mint, mi);
    const mint = a.mint.toBase58();
    tokens.push({
      mint, tokenAccount: a.address.toBase58(), tokenProgram: f.tokenProgram,
      amountRaw: a.amount, decimals: f.decimals, multiplier: f.multiplier, uiAmount: rawToUi(a.amount, f.decimals, f.multiplier),
      pick: findPick(mint),
    });
  }
  const priced = await Promise.all([quoteFor('sol'), ...tokens.map((t) => (t.amountRaw > 0n ? quoteFor(t.pick?.id ?? t.mint) : Promise.resolve(undefined)))]);
  const [solQ, ...tq] = priced;
  let source: Holding['priceSource'] = 'none';
  let ts = Math.floor(Date.now() / 1000);
  tokens.forEach((t, i) => {
    const q = tq[i];
    if (!q) return;
    t.priceUsd = q.priceUsd; t.priceNgn = q.priceNgn; t.valueNgn = t.uiAmount * q.priceNgn;
    source = q.source; ts = q.ts;
  });
  const solUi = lamports / 1e9;
  const solNgn = solQ ? solUi * solQ.priceNgn : undefined;
  if (solQ && source === 'none') source = solQ.source;
  const totalNgn = tokens.reduce((s, t) => s + (t.valueNgn ?? 0), 0) + (solNgn ?? 0);
  return { pubkey, lamports, solUi, solNgn, tokens, totalNgn, priceSource: source, ts };
}

// ---------------------------------------------------------------- send everything out
export type HoldingSendMode = 'wallet' | 'link' | 'exchange';
const SEND_CU = 400_000;

export interface BuiltHoldingSend {
  txBase64: string; sizeBytes: number; sweepLamports: number; mode: HoldingSendMode;
  moved: Array<{ mint: string; amountRaw: bigint }>;
  swap?: { mint: string; inRaw: bigint; floorUsdcRaw: bigint; expectedUsdcRaw: bigint; route: string };
  tx: import('@solana/web3.js').VersionedTransaction;
  watch?: PublicKey;
  /** exchange: this tx's place in the cash-out (remaining counts this one). */
  step?: { kind: 'swap' | 'final'; remaining: number; unpriced: string[] };
}

const progOf = (t: HeldToken) => (t.tokenProgram === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID);

/** Stand-in simulation (a busy wallet, not a kept link): move a nominal 1 UI unit and leave its accounts open. */
const STANDIN_UNITS = 1;

function moveTokenIxs(from: PublicKey, to: PublicKey, t: HeldToken, standIn = false): TransactionInstruction[] {
  const program = progOf(t);
  const mint = new PublicKey(t.mint);
  const src = new PublicKey(t.tokenAccount);
  const dst = getAssociatedTokenAddressSync(mint, to, true, program);
  const ixs = [createAssociatedTokenAccountIdempotentInstruction(from, dst, to, mint, program)];
  const amount = standIn ? BigInt(Math.min(Number(t.amountRaw), STANDIN_UNITS * 10 ** t.decimals)) : t.amountRaw;
  if (amount > 0n) ixs.push(createTransferCheckedInstruction(src, mint, dst, from, amount, t.decimals, [], program));
  if (!standIn) ixs.push(createCloseAccountInstruction(src, from, from, [], program)); // rent back to the kept key, then swept
  return ixs;
}

export async function buildHoldingSend(
  a: { from: string; to: string; mode: HoldingSendMode },
  /** mints: limit to these token mints ('sol' = the key's own lamports; used by the stand-in simulations). */
  /** skip / only: exchange steps (see buildCashOutStep). */
  opts: { conn?: Connection; mints?: string[]; standIn?: boolean; skip?: string[]; only?: string } = {},
): Promise<BuiltHoldingSend> {
  const conn = opts.conn ?? getConnection();
  const from = new PublicKey(a.from);
  const to = new PublicKey(a.to);
  if (from.equals(to)) throw new ClaimError('OTHER', 'destination must differ from this link');
  const toInfo = await assertWalletAddress(conn, to); // a token account or program would strand it (every mode)
  const h = await getHolding(a.from, conn, { mints: opts.mints });
  if (h.lamports === 0) throw new ClaimError('EMPTY_GIFT', 'This link is empty: already moved');
  const base = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: SEND_CU }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
  ];
  const { blockhash } = await conn.getLatestBlockhash();

  if (a.mode !== 'exchange') {
    const body = h.tokens.flatMap((t) => moveTokenIxs(from, to, t, opts.standIn));
    const assemble = (sweep: number) => [...base, ...body, ...(sweep > 0 ? [SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: sweep })] : [])];
    let built = compileClaim(from, assemble(0), [], blockhash);
    if (built.size === null) throw new ClaimError('OVERSIZE', 'This link holds too many different coins for one transaction');
    let sweep = 0;
    if (!opts.standIn) {
      const sim = await conn.simulateTransaction(built.tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [from.toBase58()] } });
      if (sim.value.err) throw new ClaimError('OTHER', `simulation failed: ${JSON.stringify(sim.value.err)}`);
      sweep = sim.value.accounts?.[0]?.lamports ?? 0;
      if (!toInfo && sweep > 0 && sweep < RENT_EXEMPT_SYSTEM_MIN) throw new ClaimError('OTHER', `sweep ${sweep} lamports is below the rent minimum for a new account`);
    } else sweep = 1_000_000;
    built = compileClaim(from, assemble(sweep), [], blockhash);
    if (built.size === null) throw new ClaimError('OVERSIZE', 'does not fit in one transaction');
    return {
      tx: built.tx, txBase64: Buffer.from(built.tx.serialize()).toString('base64'), sizeBytes: built.size, sweepLamports: sweep, mode: a.mode,
      moved: h.tokens.map((t) => ({ mint: t.mint, amountRaw: opts.standIn ? BigInt(Math.min(Number(t.amountRaw), STANDIN_UNITS * 10 ** t.decimals)) : t.amountRaw })),
    };
  }

  return buildCashOutStep(conn, from, to, h, base, blockhash, opts);
}

// ---------------------------------------------------------------- cash out (exchange), one tx per coin
/** Below this the key's leftover SOL is not worth a swap (fees, Jupiter minimums): it stays in the link. */
export const SOL_SWEEP_MIN = 1_000_000n;
/** Lamports kept back when the last tx sells the key's SOL: exchange USDC ATA + temporary wSOL account (rent),
 *  Lighthouse memory rent (refunded in the same tx) and the fee. */
export const SOL_SWEEP_RESERVE = 2n * BigInt(TOKEN_ACCOUNT_RENT) + 3_000_000n;
/** Rough fee per cash-out tx: 5,000 base + SEND_CU × CU price. */
const TX_FEE_EST = 5_000n + BigInt(Math.ceil((SEND_CU * CU_PRICE_MICROLAMPORTS) / 1e6));

const solSellable = (lamports: bigint) => (lamports - SOL_SWEEP_RESERVE >= SOL_SWEEP_MIN ? lamports - SOL_SWEEP_RESERVE : 0n);

export interface CashOutPlan {
  /** Priced non-USDC coins, one swap tx each (own Lighthouse floor), biggest first. */
  coins: HeldToken[];
  /** No CoinGecko price, so no floor to promise: these stay in the link. */
  unpriced: HeldToken[];
  usdc?: HeldToken;
  /** Lamports the last tx would sell right now (0 = not enough). */
  solSellRaw: bigint;
  /** A last tx: send the held USDC on and sell the leftover SOL (projected after the coin txs refund their rent). */
  final: boolean;
  steps: number;
}

/** Pure: which txs a cash-out needs. `skip`: mints already sold in this run (guards against a lagging RPC read). */
export function planCashOut(h: { lamports: number; tokens: HeldToken[] }, opts: { skip?: string[]; includeSol?: boolean } = {}): CashOutPlan {
  const skip = new Set(opts.skip ?? []);
  const rest = h.tokens.filter((t) => t.mint !== USDC_MINT && t.amountRaw > 0n && !skip.has(t.mint));
  const usd = (t: HeldToken) => t.uiAmount * (t.priceUsd ?? 0);
  const coins = rest.filter((t) => (t.priceUsd ?? 0) > 0).sort((x, y) => usd(y) - usd(x));
  const unpriced = rest.filter((t) => !((t.priceUsd ?? 0) > 0));
  const usdc = h.tokens.find((t) => t.mint === USDC_MINT);
  const includeSol = opts.includeSol ?? true;
  const solSellRaw = includeSol ? solSellable(BigInt(h.lamports)) : 0n;
  // Each coin tx closes that coin's token account (rent back to the key) and pays one fee.
  const projected = BigInt(h.lamports) + BigInt(coins.length) * (BigInt(TOKEN_ACCOUNT_RENT) - TX_FEE_EST);
  const final = (usdc?.amountRaw ?? 0n) > 0n || (includeSol && solSellable(projected) > 0n);
  return { coins, unpriced, usdc, solSellRaw, final, steps: coins.length + (final ? 1 : 0) };
}

type SwapSrc = { mint: string; amountRaw: bigint; decimals: number; multiplier: number; priceUsd?: number; tokenAccount: string; tokenProgram: 'spl' | 'token-2022' };

/**
 * Jupiter swap of `src` into `usdcDst`, wrapped in a Lighthouse delta check (≥ CoinGecko price × (1 − 1.5%)).
 * live (a real cash-out): re-quote now and refuse a saved or old CoinGecko price (PRICE_STALE) instead of reusing the
 * price read with the holding.
 */
async function swapToUsdc(conn: Connection, from: PublicKey, usdcDst: PublicKey, src: SwapSrc, closeSource: boolean, live: boolean) {
  const isSol = src.tokenAccount === ''; // the key's own lamports (a wSOL token account is swapped as a token)
  const id = isSol || src.mint === WSOL_MINT ? 'sol' : (findPick(src.mint)?.id ?? src.mint);
  let priceUsd = live ? undefined : src.priceUsd;
  if (priceUsd === undefined) {
    const q = await quoteFor(id);
    if (q && live) assertLiveQuote(q);
    priceUsd = q?.priceUsd;
  }
  if (!priceUsd) throw new ClaimError('OTHER', 'CoinGecko has no price for this coin right now, so we can\'t promise a cash-out amount');
  const usdIn = rawToUi(src.amountRaw, src.decimals, src.multiplier) * priceUsd;
  const floorUsdcRaw = computeFloorRaw({ usdcRaw: BigInt(Math.floor(usdIn * 1e6)), priceUsd: 1, decimals: 6, tolerancePct: DEFAULT_TOLERANCE_PCT });
  const quote = await getQuote({ inputMint: src.mint, outputMint: USDC_MINT, amount: src.amountRaw, maxAccounts: 28 });
  const si = await getSwapInstructions({ quote, userPublicKey: from.toBase58(), destinationTokenAccount: usdcDst.toBase58(), wrapAndUnwrapSol: isSol });
  const alts: AddressLookupTableAccount[] = [];
  for (const addr of si.addressLookupTableAddresses ?? []) {
    const r = await conn.getAddressLookupTable(new PublicKey(addr));
    if (r.value) alts.push(r.value);
  }
  const [memory, bump] = memoryPda(from);
  const ixs: TransactionInstruction[] = [
    ...(si.setupInstructions ?? []).map(toIx),
    memoryWriteIx({ payer: from, memory, bump, source: usdcDst, writeType: { kind: 'AccountData', offset: 64, length: 8 } }),
    toIx(si.swapInstruction),
    ...(si.cleanupInstruction ? [toIx(si.cleanupInstruction)] : []),
    assertAccountDeltaIx({ memory, target: usdcDst, assertion: { kind: 'DataU64', aOffset: 0, bOffset: 64, value: floorUsdcRaw, op: IntegerOperator.GreaterThanOrEqual } }),
    memoryCloseIx({ payer: from, memory, bump }),
  ];
  if (!isSol && closeSource) ixs.push(createCloseAccountInstruction(new PublicKey(src.tokenAccount), from, from, [], src.tokenProgram === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID));
  return { ixs, alts, swap: { mint: src.mint, inRaw: src.amountRaw, floorUsdcRaw, expectedUsdcRaw: BigInt(quote.outAmount), route: routeLabel(quote) } };
}

/**
 * Exchange (cash out), one step per call, built from what the key holds now: the biggest priced coin left is sold
 * to USDC straight into the exchange's USDC ATA (own floor); once none is left, the last tx sends the key's USDC on
 * and sells the leftover SOL (beyond fees and rent) into the same ATA. The browser signs and sends each step, then
 * asks for the next. `only` (stand-in simulations): build that coin's step (a mint) or 'final' regardless of order.
 */
async function buildCashOutStep(
  conn: Connection, from: PublicKey, to: PublicKey, h: Holding, base: TransactionInstruction[], blockhash: string,
  opts: { mints?: string[]; standIn?: boolean; skip?: string[]; only?: string },
): Promise<BuiltHoldingSend> {
  const plan = planCashOut(h, { skip: opts.skip, includeSol: !opts.mints || opts.mints.includes('sol') });
  const usdcDst = getAssociatedTokenAddressSync(USDC, to, true);
  const body: TransactionInstruction[] = [createAssociatedTokenAccountIdempotentInstruction(from, usdcDst, to, USDC)];
  const moved: BuiltHoldingSend['moved'] = [];
  const target = opts.only ?? plan.coins[0]?.mint ?? (plan.final || plan.usdc ? 'final' : undefined);
  if (!target) throw new ClaimError('EMPTY_GIFT', plan.unpriced.length ? 'Nothing left we can price: the rest stays in your link' : 'Nothing to cash out');
  const step = { kind: (target === 'final' ? 'final' : 'swap') as 'swap' | 'final', remaining: Math.max(1, plan.steps), unpriced: plan.unpriced.map((t) => t.mint) };
  let swapInfo: BuiltHoldingSend['swap'];
  let alts: AddressLookupTableAccount[] = [];

  if (target !== 'final') {
    const coin = plan.coins.find((t) => t.mint === target);
    if (!coin) throw new ClaimError('OTHER', 'That coin is not in this link, or has no price');
    const amountRaw = opts.standIn ? BigInt(Math.min(Number(coin.amountRaw), STANDIN_UNITS * 10 ** coin.decimals)) : coin.amountRaw;
    const s = await swapToUsdc(conn, from, usdcDst, { ...coin, amountRaw }, !opts.standIn, !opts.standIn);
    body.push(...s.ixs); alts = s.alts; swapInfo = s.swap;
    moved.push({ mint: coin.mint, amountRaw });
  } else {
    const u = plan.usdc;
    const usdcRaw = u ? (opts.standIn ? (u.amountRaw < 1_000_000n ? u.amountRaw : 1_000_000n) : u.amountRaw) : 0n;
    if (u && usdcRaw > 0n) {
      body.push(createTransferCheckedInstruction(new PublicKey(u.tokenAccount), USDC, usdcDst, from, usdcRaw, 6));
      moved.push({ mint: USDC_MINT, amountRaw: usdcRaw });
    }
    if (u && !opts.standIn) body.push(createCloseAccountInstruction(new PublicKey(u.tokenAccount), from, from));
    const solRaw = opts.standIn ? 50_000_000n : plan.solSellRaw;
    if (solRaw > 0n && (!opts.mints || opts.mints.includes('sol'))) {
      const s = await swapToUsdc(conn, from, usdcDst, { mint: WSOL_MINT, amountRaw: solRaw, decimals: 9, multiplier: 1, tokenAccount: '', tokenProgram: 'spl' }, false, !opts.standIn);
      body.push(...s.ixs); alts = s.alts; swapInfo = s.swap;
      moved.push({ mint: WSOL_MINT, amountRaw: solRaw });
    }
    if (!moved.length) throw new ClaimError('EMPTY_GIFT', 'Nothing to cash out');
  }
  const built = compileClaim(from, [...base, ...body], alts, blockhash);
  if (built.size === null) throw new ClaimError('OVERSIZE', 'This cash-out step does not fit in one transaction');
  return { tx: built.tx, txBase64: Buffer.from(built.tx.serialize()).toString('base64'), sizeBytes: built.size, sweepLamports: 0, mode: 'exchange', moved, swap: swapInfo, watch: usdcDst, step };
}
