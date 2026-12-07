// HTTP contract between the UI (app/ pages, client components) and the server routes.
// BigInts travel as decimal strings. All routes return ApiError with a non-2xx status on failure.
export type ApiErrorCode = 'EMPTY_GIFT' | 'PRICE_MOVED' | 'OVERSIZE' | 'REFUSED';
export type ApiError = { error: string; code?: ApiErrorCode };
import type { NairaRates, PickQuote, SafetyBadge, Pick } from '@/lib/types';

// ---- Owned by the CoinGecko builder (app/api/cg/*) ----
/** GET /api/cg/rates */
export type RatesResponse = NairaRates;
/** GET /api/cg/quotes?ids=usdc,sol,aaplx  (Pick ids from PRESETS/SHELF_EXTRAS, or raw mints) */
export type QuotesResponse = { quotes: PickQuote[] };
/** GET /api/cg/badge?mint=<mint> */
export type BadgeResponse = SafetyBadge & { pick?: Pick };
/** GET /api/cg/history?id=<pickId>&days=180  → naira value of ₦20k-equivalent over time (Tier 2) */
export type HistoryResponse = { pickId: string; points: Array<{ ts: number; priceNgn: number }>; source: 'coingecko' | 'fixture' };

// ---- Gift link shape ----
// https://<site>/g/<giftPubkey>?f=<sender name>&m=<message>&n=<naira amount>#<base58 seed>
// f/m/n are public (they feed the WhatsApp preview card); the seed after # never reaches a server.
// Kept-link pages: /k/<pubkey>#<seed>. Reclaims are relayed through POST /api/claim/submit (any signed tx).

// ---- Owned by the Solana core builder (app/api/gift/*, app/api/claim/*, app/api/send/*) ----
/** GET /api/gift/<giftPubkey> */
export type GiftStateResponse = { giftPubkey: string; usdcRaw: string; lamports: number; claimed: boolean };

/** POST /api/send/build  — sender's wallet signs this (funds the gift key with USDC + 0.006 SOL) */
export type SendBuildRequest = { sender: string; giftPubkey: string; usdcRaw: string };
export type SendBuildResponse = { txBase64: string; feeLamports: number };

/** POST /api/claim/plan — server builds the unsigned claim tx and simulates it; browser signs with the gift key */
export type ClaimPlanRequest = {
  giftPubkey?: string;     // required unless stand_in
  receiver?: string;       // required unless stand_in
  pickId: string;          // or a mint for "paste any token" (must pass the badge)
  usdcRaw?: string;        // required unless stand_in (default 14.2 USDC)
  simulate?: boolean;      // default true
  stand_in?: boolean;      // demo path: simulate with SIM_STANDIN_WALLET / showcase gift, sigVerify:false
};
export type ClaimPlanResponse = {
  floorRaw: string; floorUi: number; floorNgn: number;
  expectedOutRaw: string; expectedOutUi: number; expectedNgn: number;
  route: string; sizeBytes: number; memo: string; txBase64: string;
  priceUsd: number; priceTs: number; quoteExpiresAt: number;   // 30 s lock
  sim?: { ok: boolean; code?: 'PRICE_MOVED' | 'EMPTY_GIFT' | 'OVERSIZE' | 'OTHER'; err?: string; unitsConsumed?: number };
};

/** POST /api/claim/submit — browser sends the gift-key-signed tx; server relays and confirms */
export type ClaimSubmitRequest = { signedTxBase64: string };
export type ClaimSubmitResponse = { signature: string; confirmed: boolean; receivedRaw?: string };

/** POST /api/reclaim/plan — sender takes back an unclaimed gift (gift key signs; same keep-in-link machinery) */
export type ReclaimPlanRequest = { giftPubkey: string; to: string };
export type ReclaimPlanResponse = { txBase64: string };
