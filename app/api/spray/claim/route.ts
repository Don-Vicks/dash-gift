// A guest's claim of one Spray share: the normal claim (Jupiter + Lighthouse floor) from the share key, plus the
// `dash:spray:<envelope>:<i>:<name>` memo that puts the guest's name on the party screen.
import { Keypair } from '@solana/web3.js';
import type { SprayClaimRequest, SprayClaimResponse } from '@/lib/api-contract';
import { getBadge } from '@/lib/coingecko/badge';
import { buildClaim, simulateClaim } from '@/lib/solana/claim';
import { QUOTE_LOCK_SECONDS, SIM_STANDIN_WALLET } from '@/lib/solana/constants';
import { rawToUi } from '@/lib/solana/floor';
import { assertPubkey, fail, json, parseRaw, readJson } from '@/lib/solana/http';
import { findPick, getQuoteForPick, isMint, pickFromMint } from '@/lib/solana/picks';
import { getConnection } from '@/lib/solana/rpc';
import { buildSprayMemo, SPRAY_MAX_SHARES, sprayStillFundedWords } from '@/lib/solana/spray';
import { getGiftState } from '@/lib/solana/state';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DEMO_USDC_RAW = 3_000_000n; // one ≈ ₦4k share

export async function POST(req: Request) {
  try {
    const b = await readJson<SprayClaimRequest>(req);
    const conn = getConnection();
    const envelope = assertPubkey(b.envelope, 'envelope');
    if (!Number.isInteger(b.index) || b.index < 0 || b.index >= SPRAY_MAX_SHARES) throw new Error('index out of range');
    if (typeof b.name !== 'string') throw new Error('name required');
    if (typeof b.pickId !== 'string') throw new Error('pickId required');
    let pick = findPick(b.pickId);
    if (!pick) {
      if (!isMint(b.pickId)) throw new Error(`unknown pick ${b.pickId}`);
      const badge = await getBadge(b.pickId);
      if (badge.verdict === 'refused') return json({ error: 'This coin failed our real-coin check', code: 'REFUSED', reasonCodes: badge.reasonCodes }, 422);
      pick = await pickFromMint(conn, b.pickId);
    }

    const standIn = !!b.stand_in;
    const share = standIn ? SIM_STANDIN_WALLET : assertPubkey(b.sharePubkey, 'sharePubkey');
    const receiver = typeof b.receiver === 'string' && b.receiver ? assertPubkey(b.receiver, 'receiver') : standIn ? Keypair.generate().publicKey.toBase58() : assertPubkey(b.receiver, 'receiver');
    const usdcRaw = standIn
      ? (typeof b.usdcRaw === 'string' && b.usdcRaw ? parseRaw(b.usdcRaw, 'usdcRaw') : DEMO_USDC_RAW)
      : (await getGiftState(conn, share)).usdcRaw;

    const sprayMemo = buildSprayMemo(envelope, b.index, b.name);
    const quote = await getQuoteForPick(pick, { requireLive: !b.stand_in });
    const built = await buildClaim(
      { giftPubkey: share, receiver, pick, usdcRaw, priceUsd: quote.priceUsd, priceTs: quote.ts },
      { conn, standIn, poolAddress: quote.poolAddress, extraMemo: sprayMemo },
    );
    const sim = b.simulate === false ? undefined : await simulateClaim(built, conn);
    // EMPTY_GIFT but the share still holds USDC and SOL: nobody caught it, this coin just can't be paid for from it.
    // Said in plain words (422), so the guest picks another coin instead of skipping a funded share.
    if (!standIn && sim && !sim.ok && sim.code === 'EMPTY_GIFT') {
      const words = sprayStillFundedWords(sim, await getGiftState(conn, share), pick.id);
      if (words) return json({ error: words }, 422);
    }
    const expectedOutUi = rawToUi(built.expectedOutRaw, built.decimals, built.multiplier);
    return json<SprayClaimResponse>({
      floorRaw: built.floorRaw.toString(), floorUi: built.floorUi, floorNgn: built.floorUi * quote.priceNgn,
      expectedOutRaw: built.expectedOutRaw.toString(), expectedOutUi, expectedNgn: expectedOutUi * quote.priceNgn,
      route: built.route, sizeBytes: built.sizeBytes, memo: built.memo, txBase64: built.txBase64, lastValidBlockHeight: built.lastValidBlockHeight,
      priceUsd: quote.priceUsd, priceTs: quote.ts, quoteExpiresAt: Math.floor(Date.now() / 1000) + QUOTE_LOCK_SECONDS,
      sim: sim && { ok: sim.ok, code: sim.code, err: sim.err, unitsConsumed: sim.unitsConsumed },
      sprayMemo: built.extraMemo,
    });
  } catch (e) {
    return fail(e);
  }
}
