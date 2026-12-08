// POST /api/paj/account: check a Nigerian bank account with Paj and get the Solana address that pays it in naira.
// The account number goes to Paj only; Dash doesn't store or log it.
import type { PajAccountRequest, PajAccountResponse } from '@/lib/api-contract';
import { friendlyPajError, isAccountNumber, isBankCode, pajEnabled, registerAccount } from '@/lib/paj/client';
import { json, readJson } from '@/lib/solana/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Each check calls the bank: a small per-IP limit on this server instance.
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5_000) hits.clear();
  return recent.length > 8;
}

export async function POST(req: Request) {
  if (!pajEnabled()) return json({ error: 'Cash-out to a bank is not switched on yet. Use an exchange app instead.' }, 503);
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (limited(ip)) return json({ error: 'Too many checks just now. Wait a minute, then try again.' }, 429);
  let b: PajAccountRequest;
  try { b = await readJson<PajAccountRequest>(req); } catch { return json({ error: 'body must be JSON' }, 400); }
  const accountNumber = typeof b.accountNumber === 'string' ? b.accountNumber.replace(/\s+/g, '') : '';
  if (!isBankCode(b.bankCode)) return json({ error: 'Pick your bank from the list.' }, 400);
  if (!isAccountNumber(accountNumber)) return json({ error: 'An account number has 10 digits.' }, 400);
  try {
    const a = await registerAccount(b.bankCode, accountNumber);
    return json<PajAccountResponse>({ accountName: a.accountName, bank: a.bank, last4: accountNumber.slice(-4), address: a.address });
  } catch (e) {
    const f = friendlyPajError(e);
    return json({ error: f.error }, f.status);
  }
}
