// Read a Spray from chain with only its envelope pubkey (the server never sees the seed):
//   1. funding: getSignaturesForAddress(envelope) → the funding tx(s) → share keys (SOL transfer targets, in order,
//      from index `start` in the dash:spray-fund memo) and each share's USDC amount (the paired transferChecked);
//   2. live state: each share's lamports and USDC ATA (funded = both non-zero);
//   3. who caught what: for emptied shares, the share key's recent txs → `dash:spray:<envelope>:<i>:<name>` memo.
// Funding and outcomes are immutable once seen, so they are cached in memory; live state is cached for 2.5 s.
import { PublicKey, SystemProgram, type Connection, type VersionedTransactionResponse } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { MEMO_PROGRAM } from './constants';
import { getConnection } from './rpc';
import { tokenAmountFromData, USDC } from './state';
import { parseFundMemo, parseSprayMemo } from './spray';

export type ShareStatus = 'funded' | 'caught' | 'reclaimed' | 'empty';
export interface ShareView {
  index: number; pubkey: string; usdcRaw: bigint; status: ShareStatus;
  name?: string; signature?: string; caughtAt?: number;
}
export interface SprayView { envelope: string; n: number; found: boolean; fundedAt?: number; shares: ShareView[] }

interface Funding { n: number; fundedAt?: number; shares: Map<number, { pubkey: string; usdcRaw: bigint }> }
type Outcome = Pick<ShareView, 'status' | 'name' | 'signature' | 'caughtAt'>;

const fundingCache = new Map<string, Funding>();
const outcomeCache = new Map<string, Outcome>();
const viewCache = new Map<string, { exp: number; v: Promise<SprayView> }>();

const u64 = (d: Uint8Array, off: number) => new DataView(d.buffer, d.byteOffset).getBigUint64(off, true);

function txParts(res: VersionedTransactionResponse) {
  const msg = res.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: res.meta?.loadedAddresses });
  const key = (i: number) => keys.get(i)!.toBase58();
  const memos: string[] = [];
  for (const ix of msg.compiledInstructions) if (key(ix.programIdIndex) === MEMO_PROGRAM) memos.push(Buffer.from(ix.data).toString('utf8'));
  return { msg, key, memos };
}

/** Shares funded by one funding tx, keyed by share index. Exported for tests. */
export function parseFundingTx(res: VersionedTransactionResponse): { n: number; shares: Array<{ index: number; pubkey: string; usdcRaw: bigint }> } | null {
  if (res.meta?.err) return null;
  const { msg, key, memos } = txParts(res);
  const fund = memos.map(parseFundMemo).find(Boolean);
  if (!fund) return null;
  const sol: string[] = [];
  const usdc: bigint[] = [];
  for (const ix of msg.compiledInstructions) {
    const prog = key(ix.programIdIndex);
    if (prog === SystemProgram.programId.toBase58() && ix.data.length === 12 && ix.data[0] === 2) sol.push(key(ix.accountKeyIndexes[1]));
    if (prog === TOKEN_PROGRAM_ID.toBase58() && ix.data[0] === 12 && key(ix.accountKeyIndexes[1]) === USDC.toBase58()) usdc.push(u64(ix.data, 1));
  }
  if (sol.length !== usdc.length) return null;
  return { n: fund.n, shares: sol.map((pubkey, k) => ({ index: fund.start + k, pubkey, usdcRaw: usdc[k] })) };
}

async function getTx(conn: Connection, sig: string) {
  return conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
}

async function readFunding(conn: Connection, envelope: string): Promise<Funding | null> {
  const hit = fundingCache.get(envelope);
  if (hit && hit.shares.size === hit.n) return hit;
  const sigs = (await conn.getSignaturesForAddress(new PublicKey(envelope), { limit: 20 })).filter((s) => !s.err);
  if (!sigs.length) return null;
  const f: Funding = { n: 0, shares: new Map() };
  for (const s of sigs.reverse()) { // oldest first
    const res = await getTx(conn, s.signature);
    const p = res && parseFundingTx(res);
    if (!p) continue;
    f.n = p.n;
    f.fundedAt = f.fundedAt ?? res.blockTime ?? undefined;
    for (const sh of p.shares) if (!f.shares.has(sh.index)) f.shares.set(sh.index, { pubkey: sh.pubkey, usdcRaw: sh.usdcRaw });
  }
  if (!f.n) return null;
  fundingCache.set(envelope, f);
  return f;
}

async function readOutcome(conn: Connection, envelope: string, share: string): Promise<Outcome> {
  const hit = outcomeCache.get(share);
  if (hit) return hit;
  const sigs = (await conn.getSignaturesForAddress(new PublicKey(share), { limit: 5 })).filter((s) => !s.err);
  let out: Outcome = { status: 'empty' };
  for (const s of sigs) { // newest first
    const res = await getTx(conn, s.signature);
    if (!res) continue;
    const { key, memos } = txParts(res);
    if (key(0) !== share) continue; // the share key paid: a claim or a reclaim
    const tag = memos.map(parseSprayMemo).find((m) => m && m.envelope === envelope);
    const isClaim = !!tag || memos.some((m) => m.startsWith('dash:v1:'));
    out = { status: isClaim ? 'caught' : 'reclaimed', name: tag?.name || undefined, signature: s.signature, caughtAt: res.blockTime ?? undefined };
    break;
  }
  if (out.status !== 'empty') outcomeCache.set(share, out);
  return out;
}

async function readSpray(conn: Connection, envelope: string, nHint?: number): Promise<SprayView> {
  const f = await readFunding(conn, envelope);
  if (!f) return { envelope, n: nHint ?? 0, found: false, shares: [] };
  const idx = [...f.shares.keys()].sort((a, b) => a - b);
  const addrs = idx.flatMap((i) => {
    const pk = new PublicKey(f.shares.get(i)!.pubkey);
    return [pk, getAssociatedTokenAddressSync(USDC, pk, true)];
  });
  const infos = await conn.getMultipleAccountsInfo(addrs);
  const shares: ShareView[] = [];
  for (let k = 0; k < idx.length; k++) {
    const { pubkey, usdcRaw } = f.shares.get(idx[k])!;
    const lamports = infos[2 * k]?.lamports ?? 0;
    const held = tokenAmountFromData(infos[2 * k + 1]?.data) ?? 0n;
    if (lamports > 0 && held > 0n) { shares.push({ index: idx[k], pubkey, usdcRaw, status: 'funded' }); continue; }
    shares.push({ index: idx[k], pubkey, usdcRaw, ...(await readOutcome(conn, envelope, pubkey)) });
  }
  return { envelope, n: f.n, found: true, fundedAt: f.fundedAt, shares };
}

export function getSprayView(envelope: string, nHint?: number, conn: Connection = getConnection()): Promise<SprayView> {
  const hit = viewCache.get(envelope);
  if (hit && hit.exp > Date.now()) return hit.v;
  const v = readSpray(conn, envelope, nHint);
  viewCache.set(envelope, { exp: Date.now() + 2_500, v });
  v.catch(() => viewCache.delete(envelope));
  return v;
}
