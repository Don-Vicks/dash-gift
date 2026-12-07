import { getNairaRates } from '@/lib/coingecko/rates';
import { fail, message, ok } from '@/lib/coingecko/http';
import type { RatesResponse } from '@/lib/api-contract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const body: RatesResponse = await getNairaRates();
    return ok(body);
  } catch (e) {
    return fail(502, message(e));
  }
}
