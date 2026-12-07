// Browser-side transaction (de)serialisation. Server routes return base64; v0 or legacy both handled.
import { Transaction, VersionedTransaction, type Keypair } from '@solana/web3.js';

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function decodeTx(b64: string): VersionedTransaction | Transaction {
  const bytes = b64ToBytes(b64);
  try {
    return VersionedTransaction.deserialize(bytes);
  } catch {
    return Transaction.from(bytes);
  }
}

/** Sign an unsigned server-built tx with the gift key (in the browser) and return base64 for /api/claim/submit. */
export function signWithKey(b64: string, key: Keypair): string {
  const tx = decodeTx(b64);
  if (tx instanceof VersionedTransaction) {
    tx.sign([key]);
    return bytesToB64(tx.serialize());
  }
  tx.partialSign(key);
  return bytesToB64(tx.serialize({ requireAllSignatures: false }));
}
