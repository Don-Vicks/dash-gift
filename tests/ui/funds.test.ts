import { describe, expect, it } from 'vitest';
import { SenderError, friendlySendError, fundsShortfall, solCost, solNeeded } from '@/components/send/funds';
import { GIFT_SOL_LAMPORTS, TOKEN_ACCOUNT_RENT } from '@/lib/solana/constants';

describe('sender funds and errors', () => {
  it('says what is short, in plain words', () => {
    const need = { usdcRaw: 14_800_000n, lamports: solNeeded() };
    expect(fundsShortfall({ usdcRaw: 3_100_000n, lamports: 1e9 }, need)).toEqual(['You have $3.10 USDC; this gift needs $14.80.']);
    expect(fundsShortfall({ usdcRaw: 20_000_000n, lamports: 1e9 }, need)).toEqual([]);
    expect(fundsShortfall({ usdcRaw: 20_000_000n, lamports: 0 }, need)[0]).toMatch(/^You have 0 SOL; you need about 0\.00\d+ SOL/);
  });
  it('counts the gift SOL, dollar-account rent and fees', () => {
    expect(solCost()).toBeGreaterThan(GIFT_SOL_LAMPORTS + TOKEN_ACCOUNT_RENT);
    expect(solNeeded(10, 2)).toBeGreaterThan(solCost(10, 2));
  });
  it('never shows raw wallet errors', () => {
    expect(friendlySendError(new Error('User rejected the request.'))).toMatch(/cancelled/);
    expect(friendlySendError(new Error('Transaction simulation failed: custom program error: 0x1'))).toMatch(/enough USDC or SOL/);
    expect(friendlySendError(new Error('WalletSendTransactionError: Unexpected error'))).toBe("Your wallet couldn't send this, so nothing was sent. Try again in a minute.");
    expect(friendlySendError(new Error('fetch failed'), { signed: true })).toMatch(/My Dashes/);
    expect(friendlySendError(new SenderError('Our words.'))).toBe('Our words.');
  });
});
