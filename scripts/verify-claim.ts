// pnpm verify-claim <signature> [--record] [--no-history]
// Decodes the memo and the Lighthouse instruction bytes of a confirmed claim, recomputes floorRaw from the memo's
// CoinGecko price and the mint's scaled-UI multiplier (rounded up with a 1e-6 cushion; claims from before 8 Dec 2026
// match the old rounded-down formula, and the check says so), checks the receiver's balance change ≥ floor, and checks
// the memo price against CoinGecko's own history at that time (hourly range ± 2%). --record saves that range to
// lib/solana/fixtures/price-bands.json so the check also passes offline (COINGECKO_OFFLINE=1) and in CI.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bandKey } from '@/lib/solana/history-check';
import { getConnection } from '@/lib/solana/rpc';
import { verifyClaimTx } from '@/lib/solana/verify';

async function main() {
  const sig = process.argv[2];
  if (!sig || sig.startsWith('--')) { console.error('usage: pnpm verify-claim <signature> [--record] [--no-history]'); process.exit(2); }
  const conn = getConnection();
  const res = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (!res) { console.error('transaction not found (yet?)'); process.exit(1); }
  const r = await verifyClaimTx(res, conn, undefined, { history: !process.argv.includes('--no-history') });
  if (r.memo) console.log(`memo: ${r.memo}`);
  for (const l of r.lighthouse) {
    console.log(`lighthouse: ${JSON.stringify(l, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))}`);
  }
  for (const c of r.checks) console.log(`${c.ok ? '✔' : '✘'} ${c.text}`);
  if (process.argv.includes('--record') && r.band && r.band.source === 'coingecko') {
    const file = path.resolve(process.cwd(), 'lib/solana/fixtures/price-bands.json');
    const j = JSON.parse(readFileSync(file, 'utf8')) as { bands: Record<string, unknown> };
    j.bands[bandKey(r.band.mint, r.band.ts)] = { low: r.band.low, high: r.band.high, source: 'fixture', how: `${r.band.how} (recorded)` };
    writeFileSync(file, JSON.stringify(j, null, 2) + '\n');
    console.log(`recorded CoinGecko band for ${bandKey(r.band.mint, r.band.ts)}`);
  }
  console.log(r.ok ? 'VERIFIED: the claim enforced the CoinGecko floor.' : 'NOT VERIFIED');
  process.exit(r.ok ? 0 : 1);
}
main().catch((e) => { console.error('verify-claim failed:', e?.message ?? e); process.exit(1); });
