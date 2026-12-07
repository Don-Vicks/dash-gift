// Jupiter Swap v1: quote + swap-instructions. Keyed api.jup.ag when JUPITER_API_KEY is set, else keyless lite-api.
import { PublicKey, TransactionInstruction } from '@solana/web3.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function base(): { url: string; headers: Record<string, string> } {
  const key = process.env.JUPITER_API_KEY;
  return key
    ? { url: 'https://api.jup.ag', headers: { 'x-api-key': key } }
    : { url: 'https://lite-api.jup.ag', headers: {} };
}

export interface JupQuote {
  inputMint: string; outputMint: string; inAmount: string; outAmount: string; otherAmountThreshold: string;
  slippageBps: number; priceImpactPct: string;
  routePlan: Array<{ swapInfo: { ammKey: string; label: string; inputMint: string; outputMint: string }; percent: number }>;
  [k: string]: unknown;
}
export interface JupIx { programId: string; accounts: Array<{ pubkey: string; isSigner: boolean; isWritable: boolean }>; data: string }
export interface JupSwapIxs {
  setupInstructions?: JupIx[]; swapInstruction: JupIx; cleanupInstruction?: JupIx | null;
  addressLookupTableAddresses?: string[];
}

// The keyless tier allows about 1 request/second: space calls out.
let lastCall = 0;
async function jupFetch(path: string, init?: RequestInit): Promise<unknown> {
  const { url, headers } = base();
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(url + path, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } });
    if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Jupiter ${path.split('?')[0]} ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
    return body;
  }
  throw new Error(`Jupiter ${path.split('?')[0]}: rate limited`);
}

export async function getQuote(a: { inputMint: string; outputMint: string; amount: bigint; slippageBps?: number; maxAccounts?: number }): Promise<JupQuote> {
  const q = new URLSearchParams({
    inputMint: a.inputMint, outputMint: a.outputMint, amount: a.amount.toString(),
    slippageBps: String(a.slippageBps ?? 100), maxAccounts: String(a.maxAccounts ?? 40),
  });
  const body = (await jupFetch(`/swap/v1/quote?${q}`)) as JupQuote;
  if (!body?.outAmount) throw new Error('Jupiter quote failed: ' + JSON.stringify(body).slice(0, 200));
  return body;
}

export async function getSwapInstructions(a: {
  quote: JupQuote; userPublicKey: string; destinationTokenAccount?: string; wrapAndUnwrapSol?: boolean;
}): Promise<JupSwapIxs> {
  const body = (await jupFetch('/swap/v1/swap-instructions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: a.quote, userPublicKey: a.userPublicKey,
      destinationTokenAccount: a.destinationTokenAccount, wrapAndUnwrapSol: a.wrapAndUnwrapSol ?? false,
    }),
  })) as JupSwapIxs;
  if (!body?.swapInstruction) throw new Error('Jupiter swap-instructions failed: ' + JSON.stringify(body).slice(0, 300));
  return body;
}

export function toIx(j: JupIx): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(j.programId),
    keys: j.accounts.map((k) => ({ pubkey: new PublicKey(k.pubkey), isSigner: k.isSigner, isWritable: k.isWritable })),
    data: Buffer.from(j.data, 'base64'),
  });
}

export const routeLabel = (q: JupQuote) => [...new Set(q.routePlan.map((r) => r.swapInfo.label))].join(' + ');
export const firstPool = (q: JupQuote) => q.routePlan[0]?.swapInfo.ammKey ?? '';

/** Jupiter Price v3 (USD per UI token). Only used as a fallback when the CoinGecko module can't price a pick. */
export async function getJupiterPriceUsd(mint: string): Promise<number> {
  const body = (await jupFetch(`/price/v3?ids=${mint}`)) as Record<string, { usdPrice?: number }>;
  const p = body?.[mint]?.usdPrice;
  if (!p) throw new Error(`no Jupiter price for ${mint}`);
  return p;
}
