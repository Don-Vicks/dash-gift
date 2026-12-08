import { claimStatus } from '@/lib/solana/landing';
import { fail, json } from '@/lib/solana/http';
import { getConnection } from '@/lib/solana/rpc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/claim/status?sig=<signature>&lvh=<lastValidBlockHeight>: one look at a claim /api/claim/submit sent.
// Only a public signature travels here, never a key or seed.
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const sig = q.get('sig') ?? '';
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(sig)) throw new Error('sig must be a base58 transaction signature');
    const lvh = Number(q.get('lvh'));
    return json(await claimStatus(getConnection(), sig, Number.isSafeInteger(lvh) && lvh > 0 ? lvh : undefined));
  } catch (e) {
    return fail(e);
  }
}
