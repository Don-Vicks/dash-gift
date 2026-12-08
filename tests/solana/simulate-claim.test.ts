import { describe, expect, it } from 'vitest';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction, type Connection } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { simulateClaim } from '@/lib/solana/claim';
import { USDC } from '@/lib/solana/state';

const tokenData = (amount: bigint) => {
  const b = Buffer.alloc(165);
  b.writeBigUInt64LE(amount, 64);
  return [b.toString('base64'), 'base64'];
};

function fixture() {
  const gift = Keypair.generate().publicKey;
  const watch = Keypair.generate().publicKey;
  const msg = new TransactionMessage({
    payerKey: gift, recentBlockhash: '11111111111111111111111111111111',
    instructions: [SystemProgram.transfer({ fromPubkey: gift, toPubkey: watch, lamports: 1 })],
  }).compileToV0Message();
  return { gift, watch, tx: new VersionedTransaction(msg) };
}

function fakeConn(accounts: unknown[], seen: { addresses?: string[] }) {
  return {
    simulateTransaction: async (_tx: unknown, cfg: { accounts: { addresses: string[] } }) => {
      seen.addresses = cfg.accounts.addresses;
      return { value: { err: null, logs: [], unitsConsumed: 1234, accounts } };
    },
  } as unknown as Connection;
}

describe('simulateClaim measures the gift key', () => {
  it('asks for watch, gift and gift USDC accounts, watch first', async () => {
    const { gift, watch, tx } = fixture();
    const seen: { addresses?: string[] } = {};
    await simulateClaim({ tx, watch: { account: watch, kind: 'token', preRaw: 0n } }, fakeConn([null, null, null], seen));
    expect(seen.addresses).toEqual([watch.toBase58(), gift.toBase58(), getAssociatedTokenAddressSync(USDC, gift, true).toBase58()]);
  });

  it('closed gift accounts read as 0 left', async () => {
    const { watch, tx } = fixture();
    const r = await simulateClaim(
      { tx, watch: { account: watch, kind: 'token', preRaw: 100n } },
      fakeConn([{ lamports: 2_039_280, data: tokenData(5_390_100n) }, null, null], {}),
    );
    expect(r).toMatchObject({ ok: true, receivedRaw: 5_390_000n, giftPostLamports: 0, giftPostUsdcRaw: 0n });
  });

  it('Solana coin: counts the swap only, not the wrapped SOL, rent or sweep that also reach the receiver', async () => {
    // Stand-in: closing its wSOL account hands the receiver 16.07 SOL it already held, plus rent and a 0.001 SOL sweep.
    const { watch, tx } = fixture();
    const besidesRaw = 16_073_000_000n + 2_039_280n + 1_000_000n;
    const r = await simulateClaim(
      { tx, watch: { account: watch, kind: 'lamports', preRaw: 0n, besidesRaw } },
      fakeConn([{ lamports: Number(243_900_000n + besidesRaw), data: ['', 'base64'] }, null, null], {}),
    );
    expect(r.receivedRaw).toBe(243_900_000n);
  });

  it('stand-in wallet: reports what is really left, not 0', async () => {
    const { watch, tx } = fixture();
    const r = await simulateClaim(
      { tx, watch: { account: watch, kind: 'token', preRaw: 0n } },
      fakeConn([{ lamports: 2_039_280, data: tokenData(1n) }, { lamports: 50_000_000, data: ['', 'base64'] }, { lamports: 2_039_280, data: tokenData(85_800_000n) }], {}),
    );
    expect(r.giftPostLamports).toBe(50_000_000);
    expect(r.giftPostUsdcRaw).toBe(85_800_000n);
  });
});
