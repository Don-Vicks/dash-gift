// B28: a slow claim must hand back its signature before the route's 60 s limit, and the status check must tell
// "landed" from "ran out of time" so the receiver never sees "already opened" for her own claim.
import { afterEach, describe, expect, it, vi } from 'vitest';
import bs58 from 'bs58';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction, type Connection } from '@solana/web3.js';
import { claimStatus, CONFIRM_WAIT_MS, withTimeout } from '@/lib/solana/landing';
import { receiptFrom, signatureOf } from '@/lib/client/pending-claim';

const conn = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/solana/rpc', () => ({ getConnection: () => conn.current }));

function signedTx() {
  const gift = Keypair.generate();
  const msg = new TransactionMessage({
    payerKey: gift.publicKey, recentBlockhash: '11111111111111111111111111111111',
    instructions: [SystemProgram.transfer({ fromPubkey: gift.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 })],
  }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign([gift]);
  return { tx, b64: Buffer.from(tx.serialize()).toString('base64'), sig: bs58.encode(tx.signatures[0]) };
}

const statusConn = (status: unknown, height = 100) => ({
  getBlockHeight: async () => height,
  getSignatureStatuses: async () => ({ value: [status] }),
  getTransaction: async () => null,
}) as unknown as Connection;

afterEach(() => { vi.useRealTimers(); });

describe('/api/claim/submit', () => {
  it('returns 202 with the signature when the confirmation outlasts the wait', async () => {
    const { b64, sig } = signedTx();
    let aborted = false;
    conn.current = {
      sendRawTransaction: async () => sig,
      getBlockHeight: async () => 1000,
      confirmTransaction: (s: { abortSignal: AbortSignal }) => { s.abortSignal.addEventListener('abort', () => { aborted = true; }); return new Promise(() => undefined); },
    };
    vi.useFakeTimers();
    const { POST } = await import('@/app/api/claim/submit/route');
    const res = POST(new Request('http://x/api/claim/submit', { method: 'POST', body: JSON.stringify({ signedTxBase64: b64, lastValidBlockHeight: 1150 }) }));
    await vi.advanceTimersByTimeAsync(CONFIRM_WAIT_MS);
    const r = await res;
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ signature: sig, confirmed: false });
    expect(aborted).toBe(true);
    expect(CONFIRM_WAIT_MS).toBeLessThan(55_000); // room under maxDuration 60 for the send and the reply
  });

  it("confirms against the plan's own expiry, not a fresh blockhash", async () => {
    const { b64, sig } = signedTx();
    let seenLvh = 0;
    conn.current = {
      sendRawTransaction: async () => sig,
      getLatestBlockhash: async () => { throw new Error('must not fetch a new blockhash'); },
      confirmTransaction: async (s: { lastValidBlockHeight: number }) => { seenLvh = s.lastValidBlockHeight; return { value: { err: null } }; },
      getTransaction: async () => null,
    };
    const { POST } = await import('@/app/api/claim/submit/route');
    const r = await POST(new Request('http://x/api/claim/submit', { method: 'POST', body: JSON.stringify({ signedTxBase64: b64, lastValidBlockHeight: 4242 }) }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ signature: sig, confirmed: true });
    expect(seenLvh).toBe(4242);
  });
});

describe('claimStatus', () => {
  const sig = signedTx().sig;
  it('landed once confirmed with no error', async () => {
    expect(await claimStatus(statusConn({ confirmationStatus: 'confirmed', err: null }), sig, 90)).toEqual({ state: 'landed', receivedRaw: undefined });
  });
  it('failed with the mapped code (a price move is not "opened somewhere else")', async () => {
    const r = await claimStatus(statusConn({ confirmationStatus: 'confirmed', err: { InstructionError: [3, { Custom: 6001 }] } }), sig, 200);
    expect(r).toMatchObject({ state: 'failed', code: 'PRICE_MOVED' });
  });
  it('expired only with no trace and past the last valid height', async () => {
    expect(await claimStatus(statusConn(null, 151), sig, 150)).toEqual({ state: 'expired' });
    expect(await claimStatus(statusConn(null, 150), sig, 150)).toEqual({ state: 'pending' });
    expect(await claimStatus(statusConn({ confirmationStatus: 'processed', err: null }, 151), sig, 150)).toEqual({ state: 'pending' });
    expect(await claimStatus(statusConn(null, 999), sig)).toEqual({ state: 'pending' }); // no height known: keep asking
  });
});

describe('client helpers', () => {
  it('signatureOf reads the signature from the signed bytes before sending', () => {
    const { b64, sig } = signedTx();
    expect(signatureOf(b64)).toBe(sig);
  });
  it('receiptFrom uses the measured gain, else the plan', () => {
    const p = { expectedOutRaw: '2000000', expectedOutUi: 2, expectedNgn: 3000 };
    expect(receiptFrom(p, '1000000', 6)).toEqual({ receivedUi: 1, receivedNgn: 1500 });
    expect(receiptFrom(p, undefined, 6)).toEqual({ receivedUi: 2, receivedNgn: 3000 });
  });
  it('withTimeout gives up after the wait', async () => {
    vi.useFakeTimers();
    const r = withTimeout(new Promise(() => undefined), 10);
    await vi.advanceTimersByTimeAsync(10);
    expect(await r).toBe('timeout');
  });
});
