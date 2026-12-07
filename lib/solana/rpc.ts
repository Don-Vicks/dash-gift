// Connection factory: SOLANA_RPC_URL if set, else the public RPCs with failover and gentle retry on 429/403/5xx.
import { Connection, type Commitment } from '@solana/web3.js';
import { PUBLIC_RPCS } from './constants';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function rpcUrls(): string[] {
  const env = typeof process !== 'undefined' ? process.env.SOLANA_RPC_URL : undefined;
  return env ? [env, ...PUBLIC_RPCS] : [...PUBLIC_RPCS];
}

/**
 * fetch() that walks the RPC list: on 429/403/5xx or a network error it waits a little and tries the next URL.
 * Some public RPCs refuse certain methods with 403 (e.g. getTokenAccountBalance), so failover matters.
 */
export function failoverFetch(urls: string[], rounds = 3): typeof fetch {
  let preferred = 0;
  return (async (_input: RequestInfo | URL, init?: RequestInit) => {
    let last: Response | Error | undefined;
    for (let round = 0; round < rounds; round++) {
      for (let k = 0; k < urls.length; k++) {
        const i = (preferred + k) % urls.length;
        try {
          const res = await fetch(urls[i], init);
          if (res.ok) { preferred = i; return res; }
          last = res;
          if (![429, 403, 500, 502, 503, 504].includes(res.status)) return res;
        } catch (e) {
          last = e as Error;
        }
        await sleep(250 * (round + 1));
      }
      await sleep(600 * (round + 1));
    }
    if (last instanceof Response) return last;
    throw last ?? new Error('RPC unreachable');
  }) as typeof fetch;
}

let cached: Connection | undefined;
export function getConnection(commitment: Commitment = 'confirmed'): Connection {
  if (cached && cached.commitment === commitment) return cached;
  const urls = rpcUrls();
  const conn = new Connection(urls[0], { commitment, fetch: failoverFetch(urls), disableRetryOnRateLimit: true });
  if (commitment === 'confirmed') cached = conn;
  return conn;
}
