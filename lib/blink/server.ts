// Production wiring for buildBlinkTx: real RPC, CoinGecko prices, Jupiter.
import { PublicKey, type AddressLookupTableAccount } from '@solana/web3.js';
import { getNairaRates } from '@/lib/coingecko/rates';
import { getQuoteForPick } from '@/lib/solana/picks';
import { getConnection } from '@/lib/solana/rpc';
import type { BlinkDeps } from './build';

const altCache = new Map<string, AddressLookupTableAccount>();

export function liveDeps(): BlinkDeps {
  const conn = getConnection();
  return {
    conn,
    ngnPerUsd: async () => (await getNairaRates()).referenceNgnPerUsd,
    priceUsd: async (pick) => (await getQuoteForPick(pick, { requireLive: true })).priceUsd, // a Blink claim is always real
    loadAlts: async (addrs) => {
      const out: AddressLookupTableAccount[] = [];
      for (const a of addrs) {
        let alt = altCache.get(a);
        if (!alt) {
          const r = await conn.getAddressLookupTable(new PublicKey(a));
          if (!r.value) continue;
          alt = r.value;
          altCache.set(a, alt);
        }
        out.push(alt);
      }
      return out;
    },
  };
}
