// GET /api/paj/banks: is bank cash-out on, the banks Paj pays, and Paj's naira rate for an estimate.
import type { PajBanksResponse } from '@/lib/api-contract';
import { PajError, listBanks, offRampRate, pajEnabled, pajIsMock } from '@/lib/paj/client';
import { json } from '@/lib/solana/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!pajEnabled()) {
    console.warn('paj banks: PAJ_API_KEY is not set');
    return json<PajBanksResponse>({ enabled: false, banks: [], ngnPerUsd: null });
  }
  try {
    const [banks, ngnPerUsd] = await Promise.all([listBanks(), offRampRate()]);
    return json<PajBanksResponse>({ enabled: banks.length > 0, banks, ngnPerUsd, ...(pajIsMock() ? { mock: true } : {}) });
  } catch (e) {
    // Status and Paj's message only: never the key.
    console.warn('paj banks failed:', e instanceof PajError ? `${e.status} ${e.message}` : e instanceof Error ? e.message : String(e));
    return json<PajBanksResponse>({ enabled: false, banks: [], ngnPerUsd: null });
  }
}
