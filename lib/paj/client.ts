// Paj (docs.paj.cash): naira payouts to Nigerian bank accounts. Server-only; the key never reaches a browser.
// Dash uses Paj's "bank account address": register a bank code + account number once, get a Solana address that pays
// that account in naira, any amount, any number of times. That fits cash-out, which arrives in several transfers
// (one per coin, then the rest). No order, no KYC: payouts belong to Dash's business account at Paj.
// Env: PAJ_API_KEY (server). PAJ_MOCK=1 gives fake banks and accounts in local dev only, never in production.
import { createHash } from 'node:crypto';
import { Keypair, PublicKey } from '@solana/web3.js';

const BASE = 'https://api.paj.cash/pub/v2';
const TIMEOUT_MS = 25_000; // registering checks with the bank, so it's slower than most calls

export interface PajBank { code: string; name: string }
export interface PajAccount { accountName: string; accountNumber: string; bank: string; address: string }

export class PajError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'PajError'; }
}

const mock = () => process.env.PAJ_MOCK === '1' && process.env.NODE_ENV !== 'production';
export const pajEnabled = () => !!process.env.PAJ_API_KEY || mock();
export const pajIsMock = () => !process.env.PAJ_API_KEY && mock();

async function paj<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.PAJ_API_KEY;
  if (!key) throw new PajError(503, 'Paj is not set up');
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'x-api-key': key, ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const m = (body as { message?: unknown } | null)?.message;
    throw new PajError(res.status, Array.isArray(m) ? m.join(', ') : typeof m === 'string' ? m : `Paj HTTP ${res.status}`);
  }
  return body as T;
}

// ---- banks (cached: the list rarely changes)
const MOCK_BANKS: PajBank[] = [
  { code: '000014', name: 'Access Bank' }, { code: '000016', name: 'First Bank' }, { code: '000013', name: 'GTBank' },
  { code: '090267', name: 'Kuda' }, { code: '090405', name: 'Moniepoint' }, { code: '100004', name: 'OPay' },
  { code: '100033', name: 'PalmPay' }, { code: '000004', name: 'UBA' }, { code: '000015', name: 'Zenith Bank' },
];
let banksCache: { at: number; banks: PajBank[] } | null = null;

export function toBanks(raw: unknown): PajBank[] {
  const list = Array.isArray(raw) ? raw : (raw as { data?: unknown; banks?: unknown } | null)?.data ?? (raw as { banks?: unknown } | null)?.banks;
  if (!Array.isArray(list)) return [];
  return list
    .map((b) => ({ code: String((b as { code?: unknown }).code ?? ''), name: String((b as { name?: unknown }).name ?? '').trim() }))
    .filter((b) => b.code && b.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listBanks(): Promise<PajBank[]> {
  if (pajIsMock()) return MOCK_BANKS;
  if (banksCache && Date.now() - banksCache.at < 6 * 3600_000) return banksCache.banks;
  const banks = toBanks(await paj<unknown>('/bank?country=NG'));
  if (banks.length) banksCache = { at: Date.now(), banks };
  return banks;
}

// ---- rate (naira per 1 USD for selling). Bank-address payouts use Paj's standard rate, a little lower: an estimate.
let rateCache: { at: number; rate: number | null } | null = null;
export async function offRampRate(): Promise<number | null> {
  if (pajIsMock()) return 1340;
  if (rateCache && Date.now() - rateCache.at < 10 * 60_000) return rateCache.rate;
  try {
    const r = await paj<{ offRampRate?: { rate?: number } }>('/rate?currency=NGN');
    const rate = typeof r.offRampRate?.rate === 'number' && r.offRampRate.rate > 0 ? r.offRampRate.rate : null;
    rateCache = { at: Date.now(), rate };
    return rate;
  } catch {
    return null;
  }
}

// ---- the account: checked with the bank, returns the name to confirm and the Solana address that pays it
export const isAccountNumber = (s: unknown): s is string => typeof s === 'string' && /^\d{10}$/.test(s);
export const isBankCode = (s: unknown): s is string => typeof s === 'string' && /^[0-9A-Za-z]{3,12}$/.test(s);

export async function registerAccount(bankCode: string, accountNumber: string): Promise<PajAccount> {
  if (pajIsMock()) {
    const bank = MOCK_BANKS.find((b) => b.code === bankCode);
    if (!bank) throw new PajError(400, 'Bank not found');
    if (accountNumber.startsWith('000')) throw new PajError(400, 'Account not found');
    const seed = createHash('sha256').update(`paj-mock:${bankCode}:${accountNumber}`).digest();
    return { accountName: 'ADA TEST OKAFOR', accountNumber, bank: bank.name, address: Keypair.fromSeed(seed).publicKey.toBase58() };
  }
  const r = await paj<Partial<PajAccount>>('/bank-account', { method: 'POST', body: JSON.stringify({ bankCode, accountNumber }) });
  if (!r.address || !r.accountName) throw new PajError(502, 'Paj returned no address for this account');
  new PublicKey(r.address); // throws on a malformed address: never pay to something we can't parse
  return { accountName: r.accountName, accountNumber: r.accountNumber ?? accountNumber, bank: r.bank ?? '', address: r.address };
}

/** Plain words for the person, by what went wrong. */
export function friendlyPajError(e: unknown): { status: number; error: string } {
  if (e instanceof PajError) {
    if (e.status === 400 || e.status === 404) return { status: 400, error: "The bank couldn't find that account. Check the number and the bank." };
    if (e.status === 429) return { status: 429, error: 'Too many checks just now. Wait a minute, then try again.' };
    if (e.status === 503) return { status: 503, error: 'Cash-out to a bank is not switched on yet. Use an exchange app instead.' };
  }
  return { status: 502, error: "We couldn't reach the bank just now. Try again, or use an exchange app instead." };
}
