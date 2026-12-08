// GET /api/paj/banks: is bank cash-out on, the banks Paj pays, and Paj's naira rate for an estimate.
import type { PajBanksResponse } from '@/lib/api-contract';
import { listBanks, offRampRate, pajEnabled, pajIsMock } from '@/lib/paj/client';
import { json } from '@/lib/solana/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!pajEnabled()) return json<PajBanksResponse>({ enabled: false, banks: [], ngnPerUsd: null });
  try {
    const [banks, ngnPerUsd] = await Promise.all([listBanks(), offRampRate()]);
    return json<PajBanksResponse>({ enabled: banks.length > 0, banks, ngnPerUsd, ...(pajIsMock() ? { mock: true } : {}) });
  } catch {
    return json<PajBanksResponse>({ enabled: false, banks: [], ngnPerUsd: null });
  }
}
