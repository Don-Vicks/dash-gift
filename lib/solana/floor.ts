// Floor maths: the least the receiver must get, in raw units, from the CoinGecko price.
//   floorRaw = ceil(usdcUi / priceUsd × (1 − tol) × (1 + FLOOR_CUSHION) × 10^decimals / m)
// m = the mint's active Token-2022 scaled-UI multiplier (1 without the extension).
// Rounded UP, plus a one-in-a-million cushion, so the enforced floor is always worth at least gift × (1 − tol) in
// naira (floorUi × priceNgn ≥ usdcUi × rate × (1 − tol)), with room to spare for float noise and for a sender's
// USDC rounded down to the micro-dollar. The receiver then sees that naira rounded DOWN to ₦100 (₦19,700 on a
// ₦20,000 gift), which is never above what the chain enforces. Never looser than the old round-down floor.
import { PublicKey, type AccountInfo, type Connection } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getScaledUiAmountConfig, unpackMint, type ScaledUiAmountConfig } from '@solana/spl-token';
import { DEFAULT_TOLERANCE_PCT } from './constants';

export const USDC_DECIMALS = 6;

/** newMultiplier once its effective timestamp has passed, else multiplier; 1 for mints without the extension. */
export function activeMultiplier(cfg: Pick<ScaledUiAmountConfig, 'multiplier' | 'newMultiplier' | 'newMultiplierEffectiveTimestamp'> | null, nowSec: number): number {
  if (!cfg) return 1;
  const m = nowSec >= Number(cfg.newMultiplierEffectiveTimestamp) ? cfg.newMultiplier : cfg.multiplier;
  return m > 0 && Number.isFinite(m) ? m : 1;
}

export interface MintFacts { programId: PublicKey; decimals: number; multiplier: number; tokenProgram: 'spl' | 'token-2022' }

export function mintFactsFromAccount(mint: PublicKey, info: AccountInfo<Buffer>, nowSec = Math.floor(Date.now() / 1000)): MintFacts {
  const programId = info.owner.equals(TOKEN_2022_PROGRAM_ID) ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  if (!info.owner.equals(TOKEN_2022_PROGRAM_ID) && !info.owner.equals(TOKEN_PROGRAM_ID)) throw new Error(`${mint.toBase58()} is not a token mint`);
  const m = unpackMint(mint, info, programId);
  return {
    programId,
    decimals: m.decimals,
    multiplier: programId.equals(TOKEN_2022_PROGRAM_ID) ? activeMultiplier(getScaledUiAmountConfig(m), nowSec) : 1,
    tokenProgram: programId.equals(TOKEN_2022_PROGRAM_ID) ? 'token-2022' : 'spl',
  };
}

export async function readMintFacts(conn: Connection, mint: PublicKey, nowSec?: number): Promise<MintFacts> {
  const info = await conn.getAccountInfo(mint);
  if (!info) throw new Error(`mint ${mint.toBase58()} not found`);
  return mintFactsFromAccount(mint, info, nowSec);
}

/** One part in a million on top of the floor: covers float noise and a micro-dollar of sender rounding. */
export const FLOOR_CUSHION = 1e-6;

type FloorArgs = { usdcRaw: bigint; priceUsd: number; decimals: number; multiplier?: number; tolerancePct?: number };

/** Unrounded floor in raw units: usdcUi / priceUsd × (1 − tol) × 10^decimals / m. */
function exactFloor(a: FloorArgs): number {
  if (!(a.priceUsd > 0)) throw new Error('price must be > 0');
  const usdcUi = Number(a.usdcRaw) / 10 ** USDC_DECIMALS;
  const tol = (a.tolerancePct ?? DEFAULT_TOLERANCE_PCT) / 100;
  const m = a.multiplier ?? 1;
  return ((usdcUi / a.priceUsd) * (1 - tol) * 10 ** a.decimals) / m;
}

export function computeFloorRaw(a: FloorArgs): bigint {
  const raw = Math.ceil(exactFloor(a) * (1 + FLOOR_CUSHION));
  return BigInt(Math.max(0, raw));
}

/** The floor claims used before 8 Dec 2026 (rounded down, no cushion). Only for verify-claim on older claims. */
export function computeFloorRawLegacy(a: FloorArgs): bigint {
  return BigInt(Math.max(0, Math.floor(exactFloor(a))));
}

/** Raw → UI amount, scaled-UI aware. */
export const rawToUi = (raw: bigint, decimals: number, multiplier = 1) => (Number(raw) * multiplier) / 10 ** decimals;
