import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { activeMultiplier, computeFloorRaw, mintFactsFromAccount, rawToUi } from '@/lib/solana/floor';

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
    // 14.2 / 262.41 × 0.985 × 1e8 = 5_330_208.45…
    expect(computeFloorRaw({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8 })).toBe(5_330_208n);
  });

  it('divides by the scaled-UI multiplier (raw = UI / m)', () => {
    const plain = computeFloorRaw({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8 });
    const scaled = computeFloorRaw({ usdcRaw: 14_200_000n, priceUsd: 262.41, decimals: 8, multiplier: 1.004 });
    expect(scaled).toBe(5_308_972n); // floor(5_330_208.45 / 1.004)
    expect(Number(plain - scaled) / Number(plain)).toBeCloseTo(0.004 / 1.004, 4);
    expect(rawToUi(scaled, 8, 1.004)).toBeCloseTo(0.0533, 4);
  });

  it('honours a custom tolerance and rejects bad prices', () => {
    expect(computeFloorRaw({ usdcRaw: 10_000_000n, priceUsd: 1, decimals: 6, tolerancePct: 0 })).toBe(10_000_000n);
    expect(() => computeFloorRaw({ usdcRaw: 1n, priceUsd: 0, decimals: 6 })).toThrow();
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
