import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { activeMultiplier, computeFloorRaw, computeFloorRawLegacy, mintFactsFromAccount, rawToUi } from '@/lib/solana/floor';
import { floorNaira100 } from '@/lib/client/format';

/** A Token-2022 mint account with a ScaledUiAmountConfig extension (type 25). */
function scaledMint(decimals: number, multiplier: number, newMultiplier: number, effectiveTs: number): Buffer {
  const b = Buffer.alloc(166 + 4 + 56);
  b[44] = decimals;
  b[45] = 1; // initialized
  b[165] = 1; // AccountType::Mint
  b.writeUInt16LE(25, 166);
  b.writeUInt16LE(56, 168);
  Keypair.generate().publicKey.toBuffer().copy(b, 170);
  b.writeDoubleLE(multiplier, 202);
  b.writeBigInt64LE(BigInt(effectiveTs), 210);
  b.writeDoubleLE(newMultiplier, 218);
  return b;
}
const info = (data: Buffer, owner: PublicKey) => ({ data, owner, lamports: 1, executable: false, rentEpoch: 0 });

describe('floor maths', () => {
  it('AAPLx-like: 14.2 USDC at $262.41, 1.5% tolerance, 8 decimals, no multiplier', () => {
    // 14.2 / 262.41 × 0.985 × 1e8 = 5_330_208.45…; × (1 + 1e-6) = 5_330_213.78… rounded up
    expect(computeFloorRaw({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8 })).toBe(5_330_214n);
    expect(computeFloorRawLegacy({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8 })).toBe(5_330_208n);
  });

  it('divides by the scaled-UI multiplier (raw = UI / m)', () => {
    const plain = computeFloorRaw({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8 });
    const scaled = computeFloorRaw({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8, multiplier: 1.004 });
    expect(scaled).toBe(5_308_978n); // ceil(5_330_208.45 / 1.004 × (1 + 1e-6))
    expect(Number(plain - scaled) / Number(plain)).toBeCloseTo(0.004 / 1.004, 4);
    expect(rawToUi(scaled, 8, 1.004)).toBeCloseTo(0.0533, 4);
  });

  it('honours a custom tolerance and rejects bad prices', () => {
    expect(computeFloorRaw({ usdcRaw: 10_000_000n, priceUsd: 1, decimals: 6, tolerancePct: 0 })).toBe(10_000_010n);
    expect(computeFloorRawLegacy({ usdcRaw: 10_000_000n, priceUsd: 1, decimals: 6, tolerancePct: 0 })).toBe(10_000_000n);
    expect(() => computeFloorRaw({ usdcRaw: 1n, priceUsd: 0, decimals: 6 })).toThrow();
  });

  it('a ₦20,000 gift always shows ₦19,700, never more than the chain enforces, never looser than before', () => {
    // Sender side rounds the USDC down to the micro-dollar (usdToUsdcRaw), so the gift can be a hair under ₦20,000.
    const coins = [
      { priceUsd: 262.41, decimals: 8, multiplier: 1 },      // AAPLx-like
      { priceUsd: 238.7, decimals: 8, multiplier: 1.0038 },  // scaled-UI xStock
      { priceUsd: 4312.55, decimals: 6, multiplier: 1 },     // PAXG-like: coarse raw unit
      { priceUsd: 133.27, decimals: 9, multiplier: 1 },      // SOL in lamports
      { priceUsd: 1.0001, decimals: 6, multiplier: 1 },      // a stablecoin
    ];
    for (const rate of [1355.63, 1407.11, 1450, 1462.987, 1532.5]) {
      for (const exactOrDown of [Math.floor, Math.round]) {
        const usdcRaw = BigInt(exactOrDown((20_000 / rate) * 1e6));
        for (const c of coins) {
          const priceNgn = c.priceUsd * rate;
          const floorRaw = computeFloorRaw({ usdcRaw, ...c });
          const enforcedNgn = rawToUi(floorRaw, c.decimals, c.multiplier) * priceNgn;
          expect(floorNaira100(enforcedNgn)).toBe(19_700);
          expect(enforcedNgn).toBeGreaterThan(19_700);
          expect(floorRaw).toBeGreaterThanOrEqual(computeFloorRawLegacy({ usdcRaw, ...c }));
        }
      }
    }
  });

  it('picks newMultiplier only after its effective time', () => {
    const cfg = { multiplier: 1.0, newMultiplier: 1.0038, newMultiplierEffectiveTimestamp: 1_800_000_000n };
    expect(activeMultiplier(cfg, 1_799_999_999)).toBe(1.0);
    expect(activeMultiplier(cfg, 1_800_000_000)).toBe(1.0038);
    expect(activeMultiplier(null, 0)).toBe(1);
  });

  it('reads the multiplier from a Token-2022 mint account', () => {
    const mint = Keypair.generate().publicKey;
    const data = scaledMint(8, 1.002, 1.0038, 1_700_000_000);
    expect(mintFactsFromAccount(mint, info(data, TOKEN_2022_PROGRAM_ID), 1_600_000_000)).toMatchObject({ decimals: 8, multiplier: 1.002, tokenProgram: 'token-2022' });
    expect(mintFactsFromAccount(mint, info(data, TOKEN_2022_PROGRAM_ID), 1_800_000_000).multiplier).toBe(1.0038);
  });

  it('classic SPL mints have multiplier 1', () => {
    const b = Buffer.alloc(82); b[44] = 6; b[45] = 1;
    expect(mintFactsFromAccount(Keypair.generate().publicKey, info(b, TOKEN_PROGRAM_ID))).toMatchObject({ decimals: 6, multiplier: 1, tokenProgram: 'spl' });
  });
});
