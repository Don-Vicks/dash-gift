// Shared bits for the zero-funds scripts: public RPC, keyless Jupiter, simulation only. Nothing is ever submitted.
import { Keypair } from '@solana/web3.js';
import type { Pick, SimResult } from '@/lib/types';
import { buildClaim, ClaimError, simulateClaim, type BuildOpts, type BuiltClaim } from '@/lib/solana/claim';
import { SHOWCASE_GIFT_PUBKEY, SIM_STANDIN_WALLET } from '@/lib/solana/constants';
import { rawToUi } from '@/lib/solana/floor';
import { findPick, getQuoteForPick } from '@/lib/solana/picks';
import { getConnection } from '@/lib/solana/rpc';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return fallback;
}

export function demoGift(): { giftPubkey: string; standIn: boolean; label: string } {
  if (SHOWCASE_GIFT_PUBKEY) return { giftPubkey: SHOWCASE_GIFT_PUBKEY, standIn: false, label: 'showcase gift' };
  return { giftPubkey: SIM_STANDIN_WALLET, standIn: true, label: 'stand-in wallet, no showcase gift set; simulation only' };
}

export function resolvePickOrExit(id: string): Pick {
  const p = findPick(id);
  if (!p) { console.error(`unknown pick "${id}"`); process.exit(2); }
  return p;
}

export interface DemoRun {
  built: BuiltClaim; sim: SimResult; pick: Pick; priceUsd: number;
  priceSource: string; priceTs: number; rateSource?: string; rateTs?: number;
}

/** "live CoinGecko at <ISO>" / "fixture from 7 Dec 2026 (1 day old)": where a price or rate came from. */
export function describeSource(source: string | undefined, ts: number | undefined): string {
  if (!source || !ts) return 'unknown';
  const at = new Date(ts * 1000);
  if (source === 'coingecko') return `live CoinGecko at ${at.toISOString()}`;
  const days = Math.floor((Date.now() - at.getTime()) / 86_400_000);
  const day = at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `fixture from ${day} (${days < 1 ? 'under a day' : days === 1 ? '1 day' : `${days} days`} old)`;
}

export async function runClaimSim(
  pick: Pick, usdcRaw: bigint,
  opts: Omit<BuildOpts, 'conn' | 'standIn'> & { giftPubkey?: string; standIn?: boolean; mode?: 'delta' | 'abs'; receiver?: string } = {},
): Promise<DemoRun> {
  const conn = getConnection();
  const g = opts.giftPubkey ? { giftPubkey: opts.giftPubkey, standIn: !!opts.standIn } : demoGift();
  const quote = await getQuoteForPick(pick);
  const receiver = opts.receiver ?? Keypair.generate().publicKey.toBase58(); // default keep-in-link: a brand-new key
  const built = await buildClaim(
    { giftPubkey: g.giftPubkey, receiver, pick, usdcRaw, priceUsd: quote.priceUsd, priceTs: quote.ts, mode: opts.mode },
    { ...opts, conn, standIn: g.standIn, poolAddress: opts.poolAddress ?? quote.poolAddress },
  );
  await sleep(400);
  const sim = await simulateClaim(built, conn);
  return {
    built, sim, pick, priceUsd: quote.priceUsd,
    priceSource: quote.priceSource ?? quote.source, priceTs: quote.priceTs ?? quote.ts,
    rateSource: quote.rateSource, rateTs: quote.rateTs,
  };
}

/** UI amount the receiver gets from the swap itself (SOL: minus rent/extras and the sweep). */
export function receivedUi(r: DemoRun): number {
  let raw = r.sim.receivedRaw ?? 0n;
  if (r.built.kind === 'sol') raw -= r.built.extrasLamports + BigInt(r.built.sweepLamports);
  return rawToUi(raw, r.built.decimals, r.built.multiplier);
}

export const fmt = (n: number) => (n >= 1 ? n.toFixed(4) : n.toPrecision(4));
export { ClaimError };
