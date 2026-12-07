import { describe, expect, it } from 'vitest';
import { AddressLookupTableAccount, Keypair, PublicKey, TransactionInstruction } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { assembleClaimIxs, buildMemo, compileClaim, mapTxError, parseMemo, type AssembleArgs } from '@/lib/solana/claim';
import { TX_SIZE_LIMIT, USDC_MINT, WSOL_MINT } from '@/lib/solana/constants';
import { LH_PROGRAM_ID } from '@/lib/solana/lighthouse';

const pk = () => Keypair.generate().publicKey;
const JUP = new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4');

/** A Whirlpool-like Jupiter route: 18 accounts behind one ALT, ~60 bytes of data. */
function mockSwap(gift: PublicKey, nAccounts = 18) {
  const accts = Array.from({ length: nAccounts }, pk);
  const alt = new AddressLookupTableAccount({ key: pk(), state: { deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: accts } });
  const swap = new TransactionInstruction({
    programId: JUP,
    keys: [{ pubkey: gift, isSigner: true, isWritable: true }, ...accts.map((a) => ({ pubkey: a, isSigner: false, isWritable: true }))],
    data: Buffer.alloc(60, 7),
  });
  return { alt, swap };
}

function args(kind: AssembleArgs['kind'], gift: PublicKey, mode: 'delta' | 'abs' = 'delta'): AssembleArgs {
  const { swap } = mockSwap(gift);
  const mint = kind === 'usdc' ? new PublicKey(USDC_MINT) : kind === 'sol' ? new PublicKey(WSOL_MINT) : pk();
  const floorRaw = 5_330_208n;
  return {
    gift, receiver: pk(), kind, mint, tokenProgram: kind === 'token' ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID, decimals: 8,
    usdcRaw: 14_200_000n, floorRaw, mode, swap: kind === 'usdc' ? undefined : { setup: [], swap },
    closeGiftUsdc: true, sweepLamports: 3_123_456, solExtras: 4_078_560n,
    memo: buildMemo({ giftPubkey: gift.toBase58(), floorRaw, priceUsd: 262.41, priceTs: 1_765_130_000, poolAddress: pk().toBase58() }),
  };
}

describe('claim transaction size', () => {
  for (const [kind, mode] of [['token', 'delta'], ['token', 'abs'], ['sol', 'delta'], ['usdc', 'delta']] as const) {
    it(`${kind}/${mode} fits under ${TX_SIZE_LIMIT} bytes with a full memo`, () => {
      const gift = pk();
      const a = args(kind, gift, mode);
      const { alt, swap } = mockSwap(gift);
      if (a.swap) a.swap = { setup: [], swap };
      const { size } = compileClaim(gift, assembleClaimIxs(a), [alt], pk().toBase58());
      expect(size).not.toBeNull();
      expect(size!).toBeLessThan(TX_SIZE_LIMIT);
    });
  }

  it('reports null (oversize) for a route too big for one tx', () => {
    const gift = pk();
    const a = args('token', gift);
    a.swap = { setup: [], swap: new TransactionInstruction({ programId: JUP, keys: Array.from({ length: 40 }, () => ({ pubkey: pk(), isSigner: false, isWritable: true })), data: Buffer.alloc(200) }) };
    expect(compileClaim(gift, assembleClaimIxs(a), [], pk().toBase58()).size).toBeNull();
  });

  it('the gift key is the only signer and the fee payer', () => {
    const gift = pk();
    const a = args('token', gift);
    const { alt } = mockSwap(gift);
    const { tx } = compileClaim(gift, assembleClaimIxs(a), [alt], pk().toBase58());
    expect(tx.message.header.numRequiredSignatures).toBe(1);
    expect(tx.message.staticAccountKeys[0].equals(gift)).toBe(true);
  });
});

describe('memo + errors', () => {
  it('round-trips the dash:v1 memo', () => {
    const g = pk().toBase58(), pool = pk().toBase58();
    const m = buildMemo({ giftPubkey: g, floorRaw: 3970838n, priceUsd: 350.9087, priceTs: 1796679650, poolAddress: pool });
    expect(parseMemo(m)).toEqual({ giftPubkey: g, floorRaw: 3970838n, priceUsd: 350.9087, priceTs: 1796679650, poolAddress: pool });
    expect(parseMemo('hello')).toBeNull();
  });

  it('maps Lighthouse Custom 6001 to PRICE_MOVED and fee-payer errors to EMPTY_GIFT', () => {
    expect(mapTxError({ InstructionError: [7, { Custom: 6001 }] }, Array(8).fill(LH_PROGRAM_ID))?.code).toBe('PRICE_MOVED');
    expect(mapTxError('AccountNotFound')?.code).toBe('EMPTY_GIFT');
    expect(mapTxError('InvalidAccountForFee')?.code).toBe('EMPTY_GIFT');
    expect(mapTxError({ InstructionError: [3, { Custom: 1 }] })?.code).toBe('OTHER');
    expect(mapTxError(null)).toBeNull();
  });
});
