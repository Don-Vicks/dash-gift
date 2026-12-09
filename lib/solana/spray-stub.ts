// Offline stand-in for the Solana RPC calls the Spray reader makes (lib/solana/spray-state.ts). Pure: no network.
// Used by tests/solana/spray.test.ts and `pnpm attack spray-forged-funding` to replay funding, forged and junk txs.
import bs58 from 'bs58';
import {
  PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type AccountInfo, type ConfirmedSignatureInfo, type Connection, type SignaturesForAddressOptions, type TransactionError,
  type VersionedTransactionResponse,
} from '@solana/web3.js';
import { planFundingTxs, type SprayShareFunding } from './spray-fund';
import { SPRAY_SHARE_SOL_LAMPORTS } from './constants';

/** All-zero blockhash: the stub never checks it. */
export const STUB_BLOCKHASH = '11111111111111111111111111111111';

/** A confirmed-tx response for `tx`, as getTransaction would return it (no lookup tables, so no loaded addresses). */
export function fakeTxResponse(tx: VersionedTransaction, opts: { blockTime: number; err?: unknown; slot?: number }): VersionedTransactionResponse {
  return {
    slot: opts.slot ?? opts.blockTime,
    blockTime: opts.blockTime,
    version: 0,
    transaction: { message: tx.message, signatures: tx.signatures.map((s) => bs58.encode(s)) },
    meta: {
      err: (opts.err ?? null) as TransactionError | null,
      fee: 5000, preBalances: [], postBalances: [], innerInstructions: [], logMessages: [], preTokenBalances: [], postTokenBalances: [],
      loadedAddresses: undefined,
    },
  };
}

/** A distinct, valid-looking signature string for stub tx number `k`. */
export function fakeSig(k: number): string {
  const b = new Uint8Array(64);
  new DataView(b.buffer).setUint32(0, k + 1);
  b[63] = 7;
  return bs58.encode(b);
}

export type StubConnection = Connection & { calls: { getTransaction: string[]; getSignaturesForAddress: number } };

/**
 * `txs` in the order they landed (oldest first). getSignaturesForAddress returns the txs whose keys include the
 * address, newest first, honouring `before` and `limit`; getTransaction returns the response by signature;
 * getMultipleAccountsInfo returns `accounts` (null when missing). `calls` records what was asked, for tests.
 */
export function stubSprayConnection(a: { txs: Array<{ sig: string; res: VersionedTransactionResponse }>; accounts?: Map<string, { lamports: number; data: Uint8Array }> }): StubConnection {
  const calls = { getTransaction: [] as string[], getSignaturesForAddress: 0 };
  const byId = new Map(a.txs.map((t) => [t.sig, t.res]));
  const newestFirst = [...a.txs].reverse();
  const conn = {
    calls,
    async getSignaturesForAddress(address: PublicKey, opts: SignaturesForAddressOptions = {}): Promise<ConfirmedSignatureInfo[]> {
      calls.getSignaturesForAddress++;
      const who = address.toBase58();
      let list = newestFirst.filter((t) => t.res.transaction.message.staticAccountKeys.some((k) => k.toBase58() === who));
      if (opts.before) {
        const i = list.findIndex((t) => t.sig === opts.before);
        list = i < 0 ? [] : list.slice(i + 1);
      }
      return list.slice(0, opts.limit ?? 1000).map((t) => ({
        signature: t.sig, slot: t.res.slot, err: t.res.meta?.err ?? null, memo: null, blockTime: t.res.blockTime, confirmationStatus: 'confirmed',
      }));
    },
    async getTransaction(sig: string): Promise<VersionedTransactionResponse | null> {
      calls.getTransaction.push(sig);
      return byId.get(sig) ?? null;
    },
    async getMultipleAccountsInfo(keys: PublicKey[]): Promise<Array<AccountInfo<Buffer> | null>> {
      return keys.map((k) => {
        const acc = a.accounts?.get(k.toBase58());
        return acc ? { lamports: acc.lamports, data: Buffer.from(acc.data), owner: PublicKey.default, executable: false, rentEpoch: 0 } : null;
      });
    },
  };
  return conn as unknown as StubConnection;
}

/** The funding txs a real Spray sends (planFundingTxs), as confirmed responses one second apart. */
export function fundingResponses(a: { sender: PublicKey; envelope: PublicKey; shares: SprayShareFunding[]; blockTime: number; err?: unknown }): VersionedTransactionResponse[] {
  const txs = planFundingTxs({ sender: a.sender, envelope: a.envelope, shares: a.shares, lamportsPerShare: SPRAY_SHARE_SOL_LAMPORTS, blockhash: STUB_BLOCKHASH });
  return txs.map((t, k) => fakeTxResponse(t.tx, { blockTime: a.blockTime + k, err: a.err }));
}

/** A junk tx that names the envelope: a tiny SOL transfer with the envelope as an extra read-only key, no funding memo. */
export function junkResponse(a: { payer: PublicKey; envelope: PublicKey; blockTime: number }): VersionedTransactionResponse {
  const ix = SystemProgram.transfer({ fromPubkey: a.payer, toPubkey: a.payer, lamports: 1 });
  ix.keys.push({ pubkey: a.envelope, isSigner: false, isWritable: false });
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: a.payer, recentBlockhash: STUB_BLOCKHASH, instructions: [ix] }).compileToV0Message());
  return fakeTxResponse(tx, { blockTime: a.blockTime });
}

/** Number the responses (oldest first) with distinct fake signatures, ready for stubSprayConnection. */
export const withSigs = (list: VersionedTransactionResponse[]) => list.map((res, k) => ({ sig: fakeSig(k), res }));
