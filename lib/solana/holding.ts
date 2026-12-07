// Kept links (/k/<pk>#<seed>): what a kept-link key holds, priced in naira by CoinGecko, and the tx that moves it all out.
//   read: SOL + every SPL / Token-2022 token account of the key (amount, decimals, scaled-UI multiplier) → getPickQuote.
//   send: the kept key signs and pays.
//     wallet / link ("send it on"): move every token as-is (dest ATA idempotent, transferChecked, close the source ATA),
//       then sweep the SOL so the kept key ends at exactly 0 lamports (simulate with a 0 sweep, read the post balance).
//     exchange (cash out): an exchange's USDC (Solana) deposit address takes USDC only, so a non-USDC holding is swapped
//       to USDC by Jupiter straight into the exchange's USDC ATA, with the claim's Lighthouse delta check (≥ CoinGecko
//       price × (1 − 1.5%)) on that ATA. Leftover SOL is not sent to an exchange (it would not be credited): it stays in
//       the link, worth a few hundred naira.
import {
  AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, type Connection,
} from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createTransferCheckedInstruction, getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { Pick, PickQuote } from '@/lib/types';
import { ClaimError, compileClaim } from './claim';
import { CU_PRICE_MICROLAMPORTS, DEFAULT_TOLERANCE_PCT, RENT_EXEMPT_SYSTEM_MIN, TOKEN_ACCOUNT_RENT, USDC_MINT, WSOL_MINT } from './constants';
import { computeFloorRaw, mintFactsFromAccount, rawToUi } from './floor';
import { getQuote, getSwapInstructions, routeLabel, toIx } from './jupiter';
import { IntegerOperator, assertAccountDeltaIx, memoryCloseIx, memoryPda, memoryWriteIx } from './lighthouse';
import { findPick } from './picks';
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
  opts: { conn?: Connection; mints?: string[]; standIn?: boolean } = {},
): Promise<BuiltHoldingSend> {
  const conn = opts.conn ?? getConnection();
  const from = new PublicKey(a.from);
  const to = new PublicKey(a.to);
  if (from.equals(to)) throw new ClaimError('OTHER', 'destination must differ from this link');
  const h = await getHolding(a.from, conn, { mints: opts.mints });
  if (h.lamports === 0) throw new ClaimError('EMPTY_GIFT', 'This link is empty: already moved');
  const base = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: SEND_CU }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: CU_PRICE_MICROLAMPORTS }),
  ];
  const { blockhash } = await conn.getLatestBlockhash();

  if (a.mode !== 'exchange') {
    const toInfo = await conn.getAccountInfo(to);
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

  // exchange: everything as USDC into the exchange's USDC ATA.
  const usdcDst = getAssociatedTokenAddressSync(USDC, to, true);
  const body: TransactionInstruction[] = [createAssociatedTokenAccountIdempotentInstruction(from, usdcDst, to, USDC)];
  const moved: BuiltHoldingSend['moved'] = [];
  const usdcHeld = h.tokens.find((t) => t.mint === USDC_MINT);
  if (usdcHeld && usdcHeld.amountRaw > 0n) {
    body.push(createTransferCheckedInstruction(new PublicKey(usdcHeld.tokenAccount), USDC, usdcDst, from, usdcHeld.amountRaw, 6));
    moved.push({ mint: USDC_MINT, amountRaw: usdcHeld.amountRaw });
  }
  if (usdcHeld) body.push(createCloseAccountInstruction(new PublicKey(usdcHeld.tokenAccount), from, from));
  const others = h.tokens.filter((t) => t.mint !== USDC_MINT && t.amountRaw > 0n);
  if (others.length > 1) throw new ClaimError('OVERSIZE', 'Cash out one coin at a time: this link holds more than one');

  let swapInfo: BuiltHoldingSend['swap'];
  let alts: AddressLookupTableAccount[] = [];
  // A SOL holding is the key's own lamports: keep enough for fees, the exchange ATA, the wSOL account and memory rent.
  const solRaw = opts.standIn ? 50_000_000n : BigInt(Math.max(0, h.lamports - 2 * TOKEN_ACCOUNT_RENT - 3_000_000));
  const src = others[0] ?? (solRaw > 1_000_000n && (!opts.mints || opts.mints.includes('sol')) ? { mint: WSOL_MINT, amountRaw: solRaw, priceUsd: undefined as number | undefined, decimals: 9, multiplier: 1, tokenAccount: '', tokenProgram: 'spl' as const } : undefined);
  if (src) {
    const priceUsd = src.priceUsd ?? (await quoteFor(src.mint === WSOL_MINT ? 'sol' : (findPick(src.mint)?.id ?? src.mint)))?.priceUsd;
    if (!priceUsd) throw new ClaimError('OTHER', 'CoinGecko has no price for this coin right now, so we can\'t promise a cash-out amount');
    const usdIn = rawToUi(src.amountRaw, src.decimals, src.multiplier) * priceUsd;
    const floorUsdcRaw = computeFloorRaw({ usdcRaw: BigInt(Math.floor(usdIn * 1e6)), priceUsd: 1, decimals: 6, tolerancePct: DEFAULT_TOLERANCE_PCT });
    const isSol = src.tokenAccount === ''; // the key's own lamports (a wSOL token account is swapped as a token)
    const quote = await getQuote({ inputMint: src.mint, outputMint: USDC_MINT, amount: src.amountRaw, maxAccounts: 28 });
    const si = await getSwapInstructions({ quote, userPublicKey: from.toBase58(), destinationTokenAccount: usdcDst.toBase58(), wrapAndUnwrapSol: isSol });
    for (const addr of si.addressLookupTableAddresses ?? []) {
      const r = await conn.getAddressLookupTable(new PublicKey(addr));
      if (r.value) alts.push(r.value);
    }
    const [memory, bump] = memoryPda(from);
    body.push(
      ...(si.setupInstructions ?? []).map(toIx),
      memoryWriteIx({ payer: from, memory, bump, source: usdcDst, writeType: { kind: 'AccountData', offset: 64, length: 8 } }),
      toIx(si.swapInstruction),
      ...(si.cleanupInstruction ? [toIx(si.cleanupInstruction)] : []),
      assertAccountDeltaIx({ memory, target: usdcDst, assertion: { kind: 'DataU64', aOffset: 0, bOffset: 64, value: floorUsdcRaw, op: IntegerOperator.GreaterThanOrEqual } }),
      memoryCloseIx({ payer: from, memory, bump }),
    );
    if (!isSol) body.push(createCloseAccountInstruction(new PublicKey(src.tokenAccount), from, from, [], src.tokenProgram === 'token-2022' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID));
    moved.push({ mint: src.mint, amountRaw: src.amountRaw });
    swapInfo = { mint: src.mint, inRaw: src.amountRaw, floorUsdcRaw, expectedUsdcRaw: BigInt(quote.outAmount), route: routeLabel(quote) };
  }
  if (!moved.length) throw new ClaimError('EMPTY_GIFT', 'Nothing to cash out');
  const built = compileClaim(from, [...base, ...body], alts, blockhash);
  if (built.size === null) throw new ClaimError('OVERSIZE', 'The cash-out swap does not fit in one transaction');
  return { tx: built.tx, txBase64: Buffer.from(built.tx.serialize()).toString('base64'), sizeBytes: built.size, sweepLamports: 0, mode: a.mode, moved, swap: swapInfo, watch: usdcDst };
}
