import { Keypair } from '@solana/web3.js';
import type { ClaimPlanRequest, ClaimPlanResponse } from '@/lib/api-contract';
import { getBadge } from '@/lib/coingecko/badge';
import { buildClaim, simulateClaim } from '@/lib/solana/claim';
import { demoAttackOpts, lighthouseLine } from '@/lib/solana/demo-attack';
import { QUOTE_LOCK_SECONDS, SHOWCASE_GIFT_PUBKEY, SIM_STANDIN_WALLET } from '@/lib/solana/constants';
import { rawToUi } from '@/lib/solana/floor';
import { assertPubkey, fail, json, parseRaw, readJson } from '@/lib/solana/http';
import { findPick, getQuoteForPick, isMint, pickFromMint } from '@/lib/solana/picks';
import { getConnection } from '@/lib/solana/rpc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DEMO_USDC_RAW = 14_200_000n; // ≈ ₦20k

export async function POST(req: Request) {
  try {
    const b = await readJson<ClaimPlanRequest>(req);
    const conn = getConnection();
    if (typeof b.pickId !== 'string') throw new Error('pickId required');
    const attack = demoAttackOpts(b); // gated on the request's stand_in, not the local standIn (false with a showcase gift)

    let pick = findPick(b.pickId);
    if (!pick) {
      if (!isMint(b.pickId)) throw new Error(`unknown pick ${b.pickId}`);
      const badge = await getBadge(b.pickId);
      if (badge.verdict === 'refused') {
        return json({ error: 'This token failed the "Safe to gift" check', code: 'REFUSED', reasonCodes: badge.reasonCodes }, 422);
      }
      pick = await pickFromMint(conn, b.pickId);
    }

    let giftPubkey: string;
    let receiver: string;
    let standIn = false;
    let usdcRaw: bigint;
    if (b.stand_in) {
      giftPubkey = SHOWCASE_GIFT_PUBKEY || SIM_STANDIN_WALLET;
      standIn = !SHOWCASE_GIFT_PUBKEY;
      receiver = typeof b.receiver === 'string' && b.receiver ? assertPubkey(b.receiver, 'receiver') : Keypair.generate().publicKey.toBase58();
      usdcRaw = typeof b.usdcRaw === 'string' && b.usdcRaw ? parseRaw(b.usdcRaw, 'usdcRaw') : DEMO_USDC_RAW;
    } else {
      giftPubkey = assertPubkey(b.giftPubkey, 'giftPubkey');
      receiver = assertPubkey(b.receiver, 'receiver');
      usdcRaw = parseRaw(b.usdcRaw, 'usdcRaw');
    }

    const quote = await getQuoteForPick(pick, { requireLive: !b.stand_in });
    const built = await buildClaim(
      { giftPubkey, receiver, pick, usdcRaw, priceUsd: quote.priceUsd, priceTs: quote.ts },
      { conn, standIn, poolAddress: quote.poolAddress, ...attack },
    );
    const sim = b.simulate === false ? undefined : await simulateClaim(built, conn);
    const expectedOutUi = rawToUi(built.expectedOutRaw, built.decimals, built.multiplier);

    return json<ClaimPlanResponse>({
      floorRaw: built.floorRaw.toString(), floorUi: built.floorUi, floorNgn: built.floorUi * quote.priceNgn,
      expectedOutRaw: built.expectedOutRaw.toString(), expectedOutUi, expectedNgn: expectedOutUi * quote.priceNgn,
      route: built.route, sizeBytes: built.sizeBytes, memo: built.memo, txBase64: built.txBase64, lastValidBlockHeight: built.lastValidBlockHeight,
      priceUsd: quote.priceUsd, priceTs: quote.ts, quoteExpiresAt: Math.floor(Date.now() / 1000) + QUOTE_LOCK_SECONDS,
      sim: sim && {
        ok: sim.ok, code: sim.code, err: sim.err, unitsConsumed: sim.unitsConsumed,
        receivedRaw: sim.receivedRaw?.toString(),
        receivedUi: sim.receivedRaw != null ? rawToUi(sim.receivedRaw, built.decimals, built.multiplier) : undefined,
        giftLeftLamports: sim.giftPostLamports, giftLeftUsdcRaw: sim.giftPostUsdcRaw?.toString(),
      },
      standIn, priceSource: quote.source,
      ...(b.stand_in === true ? {
        attack: attack.floorBump ? 'short-fill' as const : undefined,
        lhLog: lighthouseLine(sim?.logs),
        inspectorMessage: Buffer.from(built.tx.message.serialize()).toString('base64'),
      } : {}),
    });
  } catch (e) {
    return fail(e);
  }
}
