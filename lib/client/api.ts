// Typed fetchers for every route in lib/api-contract.ts. BigInts travel as decimal strings.
import type {
  RatesResponse, QuotesResponse, BadgeResponse, HistoryResponse, GiftStateResponse,
  SendBuildRequest, SendBuildResponse, ClaimPlanRequest, ClaimPlanResponse,
  ClaimSubmitRequest, ClaimSubmitResponse, ClaimStatusResponse, ReclaimPlanRequest, ReclaimPlanResponse,
  SprayBuildRequest, SprayBuildResponse, SprayStateResponse, SprayClaimRequest, SprayClaimResponse,
  HoldingResponse, HoldingSendRequest, HoldingSendResponse, HoldingWithSinceResponse,
  PajBanksResponse, PajAccountRequest, PajAccountResponse,
} from '@/lib/api-contract';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(path, {
    ...rest,
    headers: json !== undefined ? { 'content-type': 'application/json', ...(rest.headers ?? {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: 'no-store',
  });
  let data: unknown = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const msg = (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string')
      ? (data as { error: string }).error : `HTTP ${res.status}`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

const enc = encodeURIComponent;

// ---- CoinGecko routes ----
export const getRates = () => call<RatesResponse>('/api/cg/rates');
export const getQuotes = (ids: string[]) => call<QuotesResponse>(`/api/cg/quotes?ids=${ids.map(enc).join(',')}`);
export const getBadge = (mint: string) => call<BadgeResponse>(`/api/cg/badge?mint=${enc(mint)}`);
export const getHistory = (id: string, days = 180) => call<HistoryResponse>(`/api/cg/history?id=${enc(id)}&days=${days}`);

// ---- Solana routes ----
export const getGift = (giftPubkey: string) => call<GiftStateResponse>(`/api/gift/${enc(giftPubkey)}`);
export const sendBuild = (req: SendBuildRequest) => call<SendBuildResponse>('/api/send/build', { method: 'POST', json: req });
export const claimPlan = (req: ClaimPlanRequest) => call<ClaimPlanResponse>('/api/claim/plan', { method: 'POST', json: req });
/** Sent, but not seen landing inside the server's wait. It may still land: ask /api/claim/status, never say "nothing moved". */
export class ClaimPendingError extends ApiError {
  constructor(public signature: string) {
    super(202, "It was sent but hasn't shown up yet. Check again in a minute.");
    this.name = 'ClaimPendingError';
  }
}
/** Resolves only once the claim confirmed; a 202 (sent, not yet seen) throws ClaimPendingError with the signature. */
export const claimSubmit = async (req: ClaimSubmitRequest) => {
  const r = await call<ClaimSubmitResponse>('/api/claim/submit', { method: 'POST', json: req });
  if (!r.confirmed) throw new ClaimPendingError(r.signature);
  return r;
};
export const claimStatus = (signature: string, lastValidBlockHeight?: number) =>
  call<ClaimStatusResponse>(`/api/claim/status?sig=${enc(signature)}${lastValidBlockHeight ? `&lvh=${lastValidBlockHeight}` : ''}`);
export const reclaimPlan = (req: ReclaimPlanRequest) => call<ReclaimPlanResponse>('/api/reclaim/plan', { method: 'POST', json: req });

// ---- BigInt string helpers ----
export const toRawString = (n: bigint) => n.toString(10);
export const fromRawString = (s: string | undefined | null): bigint => {
  if (!s || !/^-?\d+$/.test(s)) return BigInt(0);
  return BigInt(s);
};
/** Raw integer string → UI number (display only). */
export function rawToUi(raw: string | bigint | undefined | null, decimals: number): number {
  const b = typeof raw === 'bigint' ? raw : fromRawString(raw);
  const base = BigInt(10) ** BigInt(decimals);
  const whole = b / base;
  const frac = b % base;
  return Number(whole) + Number(frac) / Number(base);
}
/** USDC UI amount → raw string (6 decimals), rounded down. */
export function usdToUsdcRaw(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '0';
  return BigInt(Math.floor(usd * 1_000_000)).toString(10);
}

// ---- Spray and kept links ----
export const sprayBuild = (req: SprayBuildRequest) => call<SprayBuildResponse>('/api/spray/build', { method: 'POST', json: req });
export const getSpray = (envelope: string, n?: number) => call<SprayStateResponse>(`/api/spray/${enc(envelope)}${n ? `?n=${n}` : ''}`);
export const sprayClaim = (req: SprayClaimRequest) => call<SprayClaimResponse>('/api/spray/claim', { method: 'POST', json: req });
export const getHolding = (pubkey: string) => call<HoldingResponse>(`/api/holding/${enc(pubkey)}`);
/** Holding plus the claim memo that filled the key (for "since you got it" on a phone that didn't claim). */
export const getHoldingSince = (pubkey: string) => call<HoldingWithSinceResponse>(`/api/holding/${enc(pubkey)}?since=1`);
export const holdingSend = (req: HoldingSendRequest) => call<HoldingSendResponse>('/api/holding/send', { method: 'POST', json: req });

// ---- Bank cash-out (Paj) ----
export const pajBanks = () => call<PajBanksResponse>('/api/paj/banks');
export const pajAccount = (req: PajAccountRequest) => call<PajAccountResponse>('/api/paj/account', { method: 'POST', json: req });
