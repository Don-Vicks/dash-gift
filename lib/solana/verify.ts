// verify-claim core: decode the memo and the Lighthouse instruction bytes from a confirmed claim, recompute the floor
// from the memo's CoinGecko price, and check the receiver's balance change against it.
import { PublicKey, type Connection, type VersionedTransactionResponse } from '@solana/web3.js';
import { DEFAULT_TOLERANCE_PCT, LIGHTHOUSE_PROGRAM, MEMO_PROGRAM, USDC_MINT, WSOL_MINT } from './constants';
import { parseMemo } from './claim';
import { computeFloorRaw, computeFloorRawLegacy, readMintFacts } from './floor';
import { HISTORY_BAND_PCT, agrees, coingeckoBandAt, type PriceBand } from './history-check';
import { decodeLighthouseIx, IntegerOperator, type DecodedLighthouseIx } from './lighthouse';

export interface VerifyCheck { ok: boolean; text: string }
export interface VerifyReport {
  ok: boolean;
  memo?: string;
  lighthouse: Array<DecodedLighthouseIx & { accounts: string[] }>;
  checks: VerifyCheck[];
  /** CoinGecko's price range at the memo time (history agreement check). */
  band?: PriceBand & { mint: string; ts: number };
}

export async function verifyClaimTx(
  res: VersionedTransactionResponse, conn: Connection, tolerancePct = DEFAULT_TOLERANCE_PCT,
  opts: { history?: boolean; bandPct?: number } = {},
): Promise<VerifyReport> {
  const checks: VerifyCheck[] = [];
  const meta = res.meta;
  if (!meta) return { ok: false, lighthouse: [], checks: [{ ok: false, text: 'transaction has no meta' }] };
  checks.push({ ok: !meta.err, text: meta.err ? `transaction failed: ${JSON.stringify(meta.err)}` : 'transaction succeeded' });

  const msg = res.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: meta.loadedAddresses });
  const key = (i: number) => keys.get(i)!.toBase58();
  let memo: string | undefined;
  const lighthouse: VerifyReport['lighthouse'] = [];
  for (const ix of msg.compiledInstructions) {
    const prog = key(ix.programIdIndex);
    if (prog === MEMO_PROGRAM) { const t = Buffer.from(ix.data).toString('utf8'); if (!memo || parseMemo(t)) memo = t; } // a Spray claim has a 2nd memo
    if (prog === LIGHTHOUSE_PROGRAM) lighthouse.push({ ...decodeLighthouseIx(ix.data), accounts: ix.accountKeyIndexes.map(key) });
  }
  const m = memo ? parseMemo(memo) : null;
  checks.push({ ok: !!m, text: m ? `memo: floor ${m.floorRaw} raw at CoinGecko $${m.priceUsd} (${new Date(m.priceTs * 1000).toISOString()})` : 'no dash:v1 memo found' });
  const assertIx = lighthouse.find((l) => l.ix === 'assertAccountDelta' || l.ix === 'assertTokenAmount');
  checks.push({ ok: !!assertIx, text: assertIx ? `Lighthouse ${assertIx.ix} found` : 'no Lighthouse assertion in the transaction' });
  if (!m || !assertIx) return { ok: false, memo, lighthouse, checks };

  // 1. The bytes enforce the memo's floor.
  let target: string;
  let enforced: bigint;
  if (assertIx.ix === 'assertAccountDelta') {
    target = assertIx.accounts[1];
    enforced = assertIx.assertion.value;
    checks.push({ ok: assertIx.assertion.op === IntegerOperator.GreaterThanOrEqual, text: 'assertion operator is ≥' });
    const okVal = assertIx.assertion.kind === 'DataU64' ? enforced === m.floorRaw : enforced >= m.floorRaw;
    checks.push({ ok: okVal, text: `Lighthouse bytes enforce ${enforced} ${assertIx.assertion.kind === 'Lamports' ? '(lamports, incl. rent/sweep)' : ''} vs memo floor ${m.floorRaw}` });
  } else if (assertIx.ix === 'assertTokenAmount') {
    target = assertIx.accounts[0];
    enforced = assertIx.value;
    checks.push({ ok: enforced >= m.floorRaw, text: `absolute assertion ≥ ${enforced} (pre + floor) vs memo floor ${m.floorRaw}` });
  } else {
    return { ok: false, memo, lighthouse, checks };
  }

  // 2. What the gift spent and what the receiver got.
  const balOf = (arr: typeof meta.preTokenBalances, pred: (b: NonNullable<typeof arr>[number]) => boolean) => (arr ?? []).find(pred);
  const giftPre = balOf(meta.preTokenBalances, (b) => b.mint === USDC_MINT && b.owner === m.giftPubkey);
  const giftPost = balOf(meta.postTokenBalances, (b) => b.mint === USDC_MINT && b.owner === m.giftPubkey);
  const usdcSpent = BigInt(giftPre?.uiTokenAmount.amount ?? '0') - BigInt(giftPost?.uiTokenAmount.amount ?? '0');
  checks.push({ ok: usdcSpent > 0n, text: `gift spent ${Number(usdcSpent) / 1e6} USDC` });

  const tIdx = [...Array(keys.length).keys()].find((i) => key(i) === target)!;
  const tPost = balOf(meta.postTokenBalances, (b) => b.accountIndex === tIdx);
  const tPre = balOf(meta.preTokenBalances, (b) => b.accountIndex === tIdx);
  let mint: string, decimals: number, received: bigint;
  if (tPost) {
    mint = tPost.mint; decimals = tPost.uiTokenAmount.decimals;
    received = BigInt(tPost.uiTokenAmount.amount) - BigInt(tPre?.uiTokenAmount.amount ?? '0');
  } else {
    mint = WSOL_MINT; decimals = 9;
    received = BigInt(meta.postBalances[tIdx] - meta.preBalances[tIdx]);
  }
  checks.push({ ok: received >= m.floorRaw, text: `receiver got ${received} raw ≥ floor ${m.floorRaw}` });

  // 3. Recompute the floor from the memo price and the mint's scaled-UI multiplier at block time.
  // Claims built before 8 Dec 2026 rounded the floor down with no cushion: those match the legacy formula instead.
  let recomputed: bigint;
  let legacy = false;
  const near = (a: bigint, b: bigint) => (a > b ? a - b : b - a) <= 1n;
  if (mint === USDC_MINT) recomputed = usdcSpent;
  else {
    const multiplier = mint === WSOL_MINT ? 1 : (await readMintFacts(conn, new PublicKey(mint), res.blockTime ?? undefined)).multiplier;
    const args = { usdcRaw: usdcSpent, priceUsd: m.priceUsd, decimals, multiplier, tolerancePct };
    recomputed = computeFloorRaw(args);
    if (!near(recomputed, m.floorRaw)) {
      const old = computeFloorRawLegacy(args);
      if (near(old, m.floorRaw)) { recomputed = old; legacy = true; }
    }
  }
  checks.push({ ok: near(recomputed, m.floorRaw), text: `recomputed floor ${recomputed} from memo price (${tolerancePct}% tolerance${legacy ? ', pre-8-Dec rounding' : ''}) matches memo ${m.floorRaw}` });

  // 4. The memo price agrees with CoinGecko's own history at that time (hourly range ± band).
  let band: VerifyReport['band'];
  if (opts.history !== false) {
    const bandPct = opts.bandPct ?? HISTORY_BAND_PCT;
    const b = await coingeckoBandAt({ mint, ts: m.priceTs, poolAddress: m.poolAddress || undefined });
    if (b) {
      band = { ...b, mint, ts: m.priceTs };
      checks.push({ ok: agrees(m.priceUsd, b, bandPct), text: `CoinGecko history (${b.how}, ${b.source}): $${b.low}–$${b.high} around ${new Date(m.priceTs * 1000).toISOString()}; memo $${m.priceUsd} within ±${bandPct}%` });
    } else {
      checks.push({ ok: false, text: 'CoinGecko history: no price found for that time (and no recorded fixture)' });
    }
  }

  return { ok: checks.every((c) => c.ok), memo, lighthouse, checks, band };
}
