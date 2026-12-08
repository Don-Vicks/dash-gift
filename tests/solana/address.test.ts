import { describe, expect, it, vi } from 'vitest';
import { Keypair, PublicKey, SystemProgram, type Connection } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { BAD_ADDRESS_TEXT, assertWalletAddress, isBadDestination } from '@/lib/solana/address';
import { ClaimError } from '@/lib/solana/claim';

const LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const acct = (owner: PublicKey, executable = false) => ({ owner, executable, lamports: 2_039_280, data: Buffer.alloc(0), rentEpoch: 0 });
const connWith = (info: ReturnType<typeof acct> | null) => ({ getAccountInfo: vi.fn(async () => info) }) as unknown as Connection;

describe('destination check (B15)', () => {
  it.each([
    ['a USDC token account (Token program)', acct(TOKEN_PROGRAM_ID)],
    ['a Token-2022 account', acct(TOKEN_2022_PROGRAM_ID)],
    ['a program', acct(LOADER, true)],
  ])('refuses %s with BAD_ADDRESS', async (_label, info) => {
    expect(isBadDestination(info)).toBe(true);
    const err = await assertWalletAddress(connWith(info), Keypair.generate().publicKey).catch((e) => e);
    expect(err).toBeInstanceOf(ClaimError);
    expect((err as ClaimError).code).toBe('BAD_ADDRESS');
    expect((err as ClaimError).message).toBe(BAD_ADDRESS_TEXT);
  });

  it('allows a new wallet that has no account yet', async () => {
    await expect(assertWalletAddress(connWith(null), Keypair.generate().publicKey)).resolves.toBeNull();
  });

  it('allows a system-owned wallet, on or off the curve (Squads-style vault)', async () => {
    const info = acct(SystemProgram.programId);
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from('vault')], LOADER);
    expect(PublicKey.isOnCurve(pda.toBytes())).toBe(false);
    await expect(assertWalletAddress(connWith(info), pda)).resolves.toBe(info);
    await expect(assertWalletAddress(connWith(info), Keypair.generate().publicKey)).resolves.toBe(info);
  });
});
