// Spray (red envelope): one link, N shares. Browser-safe: no Node-only imports.
//
// Link:      <site>/s/<envelopePubkey>?f=<host>&m=<message>&n=<₦ total>&c=<N>#<seed base58>
// Envelope:  envelopePubkey = Keypair.fromSeed(seed).publicKey. It never holds funds; it is the spray's public id.
//            The funding tx carries it as a read-only "reference" key (Solana Pay style), so the server can find the
//            funding tx(s) from the envelope alone (getSignaturesForAddress) and read the share keys and amounts from them.
// Share i:   Keypair.fromSeed(sha256(seed ‖ u8 i)), i = 0..N-1. Each share is a normal gift key: USDC + SOL for claim costs.
// Claim:     the normal claim tx from the share key, plus a second memo `dash:spray:<envelope>:<i>:<name ≤16>`.
import { Keypair } from '@solana/web3.js';
import { sha256 } from '@noble/hashes/sha2.js';

export const SPRAY_MAX_SHARES = 10;
export const SPRAY_NAME_MAX = 16;
/** Smallest share, in naira (CoinGecko reference rate). */
export const SPRAY_MIN_SHARE_NGN = 1_000;

export function envelopeKeypair(seed: Uint8Array): Keypair {
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  return Keypair.fromSeed(seed);
}

/** 32-byte seed of share i: sha256(seed ‖ u8 i). */
export function shareSeed(seed: Uint8Array, i: number): Uint8Array {
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  if (!Number.isInteger(i) || i < 0 || i > 255) throw new Error('share index must be 0..255');
  const buf = new Uint8Array(33);
  buf.set(seed, 0);
  buf[32] = i;
  return sha256(buf);
}

export const shareKeypair = (seed: Uint8Array, i: number): Keypair => Keypair.fromSeed(shareSeed(seed, i));
export const sharePubkeys = (seed: Uint8Array, n: number): string[] =>
  Array.from({ length: n }, (_, i) => shareKeypair(seed, i).publicKey.toBase58());

/**
 * Only the shares this seed derives: share i must carry the key Keypair.fromSeed(sha256(seed ‖ i)). The chain list can
 * hold keys the seed doesn't make (a forged funding tx, or a tampered link); those drop out. `keys`: sharePubkeys(seed, …).
 */
export function seedShares<S extends { index: number; pubkey: string }>(keys: readonly string[], shares: S[]): S[] {
  return shares.filter((s) => Number.isInteger(s.index) && s.index >= 0 && keys[s.index] === s.pubkey);
}

/**
 * The share a guest tries next: the lowest-index funded share this guest hasn't tried yet. A share whose claim came
 * back EMPTY_GIFT (another guest caught it first) goes into `tried`, so a lost race moves on to the next share.
 * undefined: none left ("All caught").
 */
export function nextFundedShare<S extends { index: number; status: string }>(shares: S[], tried: ReadonlySet<number>): S | undefined {
  return shares.filter((s) => s.status === 'funded' && !tried.has(s.index)).sort((a, b) => a.index - b.index)[0];
}

/** Said when a share still holds its dollars and SOL but the claim for this coin can't be paid for from it. */
export const SPRAY_COST_WORDS = 'This coin costs more to deliver than this share carries. Pick Dollars or another coin.';
export const SPRAY_COST_WORDS_USDC = 'This share could not pay to deliver it this time. Nothing moved. Try again in a minute.';

/**
 * A claim simulation can come back EMPTY_GIFT from an "insufficient funds" log that has nothing to do with a lost race:
 * the share is short on SOL for a heavy coin, or a swap route comes up short. Read again after the simulation, a share
 * that still holds USDC and SOL was not caught by anyone, so the guest must not be moved on (she would skip a funded
 * share). Returns the plain words to show instead, or null when it really is empty (or the simulation said otherwise).
 */
export function sprayStillFundedWords(sim: { ok: boolean; code?: string } | undefined, after: { usdcRaw: bigint; lamports: number }, pickId: string): string | null {
  if (!sim || sim.ok || sim.code !== 'EMPTY_GIFT') return null;
  if (after.usdcRaw <= 0n || after.lamports <= 0) return null;
  return pickId === 'usdc' ? SPRAY_COST_WORDS_USDC : SPRAY_COST_WORDS;
}

/** A random number in [0, 1) from the browser's (or Node's) crypto source. */
function cryptoRand(): number {
  const b = new Uint32Array(1);
  globalThis.crypto.getRandomValues(b);
  return b[0] / 2 ** 32;
}

/**
 * The share a guest catches: one funded share this guest hasn't tried yet, picked at random, so guests who tap at the
 * same moment mostly land on different shares instead of all racing for the lowest one. A share that came back
 * EMPTY_GIFT goes into `tried`. undefined: none left ("All caught"). `rand` in [0, 1) is injectable for tests.
 */
export function pickFundedShare<S extends { index: number; status: string }>(shares: S[], tried: ReadonlySet<number>, rand: () => number = cryptoRand): S | undefined {
  const open = shares.filter((s) => s.status === 'funded' && !tried.has(s.index)).sort((a, b) => a.index - b.index);
  if (!open.length) return undefined;
  return open[Math.min(open.length - 1, Math.floor(rand() * open.length))];
}

/** Guest names go on chain: keep letters, digits, spaces and a few marks; no ':' (the memo separator). */
export function cleanName(name: string): string {
  return name.normalize('NFC').replace(/[^\p{L}\p{N} .'_-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, SPRAY_NAME_MAX);
}

export const buildSprayMemo = (envelope: string, i: number, name: string) => `dash:spray:${envelope}:${i}:${cleanName(name)}`;
export function parseSprayMemo(memo: string): { envelope: string; index: number; name: string } | null {
  const m = memo.match(/^dash:spray:([1-9A-HJ-NP-Za-km-z]{32,44}):(\d{1,3}):([^:]{0,64})$/);
  return m ? { envelope: m[1], index: Number(m[2]), name: m[3] } : null;
}

/** Funding memo, one per funding tx: `dash:spray-fund:<first share index>:<N>`. */
export const buildFundMemo = (start: number, n: number) => `dash:spray-fund:${start}:${n}`;
export function parseFundMemo(memo: string): { start: number; n: number } | null {
  const m = memo.match(/^dash:spray-fund:(\d{1,3}):(\d{1,3})$/);
  return m ? { start: Number(m[1]), n: Number(m[2]) } : null;
}

/**
 * Split totalRaw into n shares, every share ≥ minRaw, summing exactly to totalRaw.
 * equal: the remainder goes one raw unit at a time to the first shares.
 * lucky: each share gets minRaw, the rest is split by random weights (rand() in [0,1), injectable for tests).
 */
export function splitAmounts(totalRaw: bigint, n: number, mode: 'equal' | 'lucky', minRaw: bigint, rand: () => number = Math.random): bigint[] {
  if (!Number.isInteger(n) || n < 1 || n > SPRAY_MAX_SHARES) throw new Error(`shares must be 1..${SPRAY_MAX_SHARES}`);
  const N = BigInt(n);
  if (totalRaw < minRaw * N) throw new Error(`total too small: each of ${n} shares needs at least ${minRaw} raw`);
  if (mode === 'equal') {
    const base = totalRaw / N;
    const rem = totalRaw % N;
    return Array.from({ length: n }, (_, i) => base + (BigInt(i) < rem ? 1n : 0n));
  }
  const spare = totalRaw - minRaw * N;
  const w = Array.from({ length: n }, () => 0.15 + rand()); // floor on weights keeps every share a little lucky
  const sum = w.reduce((a, b) => a + b, 0);
  const SCALE = 1_000_000n;
  const out = w.map((x) => minRaw + (spare * BigInt(Math.floor((x / sum) * 1_000_000))) / SCALE);
  const given = out.reduce((a, b) => a + b, 0n);
  out[out.indexOf(out.reduce((a, b) => (b > a ? b : a)))] += totalRaw - given; // rounding dust to the biggest share
  return out;
}

/** Least USDC raw worth ₦1,000 at the reference rate (rounded up). */
export const minShareRaw = (ngnPerUsd: number, minNgn = SPRAY_MIN_SHARE_NGN): bigint => BigInt(Math.ceil((minNgn / ngnPerUsd) * 1e6));
