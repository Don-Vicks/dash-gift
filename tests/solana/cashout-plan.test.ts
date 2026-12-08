import { describe, expect, it } from 'vitest';
import { Keypair } from '@solana/web3.js';
import { TOKEN_ACCOUNT_RENT, USDC_MINT } from '@/lib/solana/constants';
import { SOL_SWEEP_MIN, SOL_SWEEP_RESERVE, planCashOut, type HeldToken } from '@/lib/solana/holding';

const mint = () => Keypair.generate().publicKey.toBase58();
function tok(over: Partial<HeldToken> & { uiAmount: number; priceUsd?: number }): HeldToken {
  return { mint: mint(), tokenAccount: mint(), tokenProgram: 'spl', amountRaw: BigInt(Math.round(over.uiAmount * 1e6)), decimals: 6, multiplier: 1, ...over };
}

describe('cash-out plan (one tx per coin, then USDC + leftover SOL)', () => {
  it('sells every priced coin, biggest first, then one last tx', () => {
    const small = tok({ uiAmount: 10, priceUsd: 0.5 });   // $5
    const big = tok({ uiAmount: 1, priceUsd: 200 });      // $200
    const mid = tok({ uiAmount: 3, priceUsd: 10 });       // $30
    const usdc = tok({ mint: USDC_MINT, uiAmount: 4, priceUsd: 1 });
    const p = planCashOut({ lamports: 20_000_000, tokens: [small, usdc, big, mid] });
    expect(p.coins.map((c) => c.mint)).toEqual([big.mint, mid.mint, small.mint]);
    expect(p.usdc?.mint).toBe(USDC_MINT);
    expect(p.final).toBe(true);
    expect(p.steps).toBe(4);
    expect(p.solSellRaw).toBe(20_000_000n - SOL_SWEEP_RESERVE);
  });

  it('leaves unpriced coins and empty accounts in the link', () => {
    const priced = tok({ uiAmount: 1, priceUsd: 5 });
    const unpriced = tok({ uiAmount: 1000 });
    const empty = tok({ uiAmount: 0, priceUsd: 5 });
    const p = planCashOut({ lamports: 5_000_000, tokens: [priced, unpriced, empty] });
    expect(p.coins.map((c) => c.mint)).toEqual([priced.mint]);
    expect(p.unpriced.map((c) => c.mint)).toEqual([unpriced.mint]);
  });

  it('skips coins already sold this run (a lagging RPC read)', () => {
    const a = tok({ uiAmount: 1, priceUsd: 5 });
    const b = tok({ uiAmount: 1, priceUsd: 50 });
    const p = planCashOut({ lamports: 5_000_000, tokens: [a, b] }, { skip: [b.mint] });
    expect(p.coins.map((c) => c.mint)).toEqual([a.mint]);
  });

  it('sweeps SOL only beyond fees and rent, and only if worth it', () => {
    expect(planCashOut({ lamports: Number(SOL_SWEEP_RESERVE + SOL_SWEEP_MIN) - 1, tokens: [] })).toMatchObject({ solSellRaw: 0n, final: false, steps: 0 });
    expect(planCashOut({ lamports: Number(SOL_SWEEP_RESERVE + SOL_SWEEP_MIN), tokens: [] })).toMatchObject({ solSellRaw: SOL_SWEEP_MIN, final: true, steps: 1 });
    expect(planCashOut({ lamports: 500_000_000, tokens: [] }, { includeSol: false })).toMatchObject({ solSellRaw: 0n, final: false });
  });

  it('counts the rent the coin txs give back toward the last SOL sale', () => {
    const coins = [tok({ uiAmount: 1, priceUsd: 5 }), tok({ uiAmount: 1, priceUsd: 6 }), tok({ uiAmount: 1, priceUsd: 7 })];
    // Too little SOL to sell now, but three closed token accounts (~0.006 SOL rent) make it worth a last tx.
    const lamports = Number(SOL_SWEEP_RESERVE) + 500_000;
    const p = planCashOut({ lamports, tokens: coins });
    expect(p.solSellRaw).toBe(0n);
    expect(3 * TOKEN_ACCOUNT_RENT).toBeGreaterThan(Number(SOL_SWEEP_MIN));
    expect(p).toMatchObject({ final: true, steps: 4 });
  });

  it('a USDC-only link is one tx', () => {
    const p = planCashOut({ lamports: 3_000_000, tokens: [tok({ mint: USDC_MINT, uiAmount: 14, priceUsd: 1 })] });
    expect(p).toMatchObject({ coins: [], final: true, steps: 1 });
  });
});
