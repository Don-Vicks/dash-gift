// HTTP contract between the UI (app/ pages, client components) and the server routes.
// BigInts travel as decimal strings. All routes return ApiError with a non-2xx status on failure.
export type ApiErrorCode = 'EMPTY_GIFT' | 'PRICE_MOVED' | 'PRICE_STALE' | 'OVERSIZE' | 'COMPUTE' | 'REFUSED' | 'BAD_ADDRESS';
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
/** `history` only when the key is empty: never funded (no txs), opened (a dash:v1 claim memo for this key), or taken back. */
export type GiftHistory = 'never-funded' | 'opened' | 'taken-back';
export type GiftStateResponse = { giftPubkey: string; usdcRaw: string; lamports: number; claimed: boolean; history?: GiftHistory };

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
  attack?: 'short-fill';   // demo only (400 without stand_in): Lighthouse floor +5% over the CoinGecko promise, so it reverts
};
export type ClaimPlanResponse = {
  floorRaw: string; floorUi: number; floorNgn: number;
  expectedOutRaw: string; expectedOutUi: number; expectedNgn: number;
  route: string; sizeBytes: number; memo: string; txBase64: string;
  lastValidBlockHeight?: number;                           // txBase64 can't land after this block height
  priceUsd: number; priceTs: number; quoteExpiresAt: number;   // 30 s lock
  sim?: {
    ok: boolean; code?: 'PRICE_MOVED' | 'EMPTY_GIFT' | 'OVERSIZE' | 'COMPUTE' | 'OTHER'; err?: string; unitsConsumed?: number;
    receivedRaw?: string; receivedUi?: number;           // measured in the simulation: what the swap put in the receiver's hands (SOL: not the rent or sweep)
    giftLeftLamports?: number; giftLeftUsdcRaw?: string; // measured on the gift key after the simulated claim
  };
  standIn?: boolean;                                       // demo ran on the public stand-in wallet, not a real gift
  priceSource?: 'coingecko' | 'fixture';                   // where priceUsd came from
  // Demo (stand_in) only, never on a real claim:
  attack?: 'short-fill';                                   // this plan is the deliberate short-fill test
  lhLog?: string;                                          // last Lighthouse log line of the simulation (0x1771 on a refusal)
  inspectorMessage?: string;                               // base64 unsigned message, for Solana Explorer's inspector
};

/** POST /api/claim/submit — browser sends the gift-key-signed tx; server relays and confirms.
 *  200 confirmed:true = landed. 202 confirmed:false = sent but not seen yet inside the server's wait: poll /api/claim/status. */
export type ClaimSubmitRequest = { signedTxBase64: string; lastValidBlockHeight?: number };
export type ClaimSubmitResponse = { signature: string; confirmed: boolean; receivedRaw?: string };

/** GET /api/claim/status?sig=<signature>&lvh=<lastValidBlockHeight> — did a sent claim land?
 *  landed/failed = final on chain; expired = the blockhash ran out with no trace, it can never land; pending = keep asking. */
export type ClaimStatusResponse = {
  state: 'landed' | 'failed' | 'expired' | 'pending';
  code?: string; error?: string;    // failed only
  receivedRaw?: string;             // landed only: the receiver's gain
};

/** POST /api/reclaim/plan — sender takes back an unclaimed gift (gift key signs; same keep-in-link machinery) */
export type ReclaimPlanRequest = { giftPubkey: string; to: string };
export type ReclaimPlanResponse = { txBase64: string };

// ---- Spray and kept links (Solana builder; app/api/spray/*, app/api/holding/*) ----
// Spray link: /s/<envelopePubkey>?f=<host>&m=<message>&n=<₦ total>&c=<shares>#<seed base58>  (add &tv=1 for the party screen)
// envelopePubkey = Keypair.fromSeed(seed).publicKey (holds nothing; the funding txs carry it as a read-only reference key).
// Share i key = Keypair.fromSeed(sha256(seed ‖ u8 i)), i = 0..c-1 (lib/solana/spray.ts).

/** POST /api/spray/build — sender's wallet signs every tx (N ≤ 10 shares; split into 2 txs when 1 doesn't fit) */
export type SprayBuildRequest = {
  sender: string;
  envelopePubkey: string;
  sharePubkeys: string[];          // derived in the browser from the seed, in index order
  usdcTotalRaw: string;
  split: 'equal' | 'lucky';
};
export type SprayBuildResponse = {
  txsBase64: string[];             // sign all, submit in order
  amountsRaw: string[];            // USDC raw per share, index order
  minShareRaw: string;             // ₦1,000 at the CoinGecko reference rate
  lamportsPerShare: number;
  feeLamports: number;
  sizes: number[];
};

/** GET /api/spray/<envelopePubkey>?n=<shares> — party screen and guest page, poll every 3 s */
export type SprayShareStatus = 'funded' | 'caught' | 'reclaimed' | 'empty';
export type SprayStateResponse = {
  envelope: string;
  n: number;
  found: boolean;                  // false until the funding tx is confirmed
  fundedAt?: number;
  sender?: string;                 // wallet that paid the first funding tx; later funding from another wallet is ignored
  totalRaw: string;
  leftRaw: string;                 // USDC still in funded shares
  ngnPerUsd?: number;              // CoinGecko reference rate, for ₦ display
  shares: Array<{ index: number; pubkey: string; usdcRaw: string; status: SprayShareStatus; name?: string; signature?: string; caughtAt?: number }>;
};

/** POST /api/spray/claim — the normal claim plan for one share, plus the guest's name memo. Guest signs with the share key. */
export type SprayClaimRequest = Omit<ClaimPlanRequest, 'giftPubkey' | 'attack'> & {
  envelope: string;
  index: number;
  sharePubkey?: string;            // required unless stand_in
  name: string;                    // ≤ 16 chars, shown on the party screen
};
export type SprayClaimResponse = ClaimPlanResponse & { sprayMemo?: string };

/** GET /api/holding/<pk> — what a kept-link key holds, in naira (CoinGecko) */
export type HoldingResponse = {
  pubkey: string;
  lamports: number;
  solNgn?: number;
  tokens: Array<{ mint: string; pickId?: string; symbol?: string; label?: string; amountRaw: string; decimals: number; uiAmount: number; priceUsd?: number; priceNgn?: number; valueNgn?: number }>;
  totalNgn: number;
  priceSource: 'coingecko' | 'fixture' | 'none';
  ts: number;
};

/** POST /api/holding/send — unsigned tx moving everything out of a kept-link key (the kept key signs and pays) */
export type HoldingSendRequest = {
  from: string;                    // kept-link pubkey
  to: string;                      // wallet, exchange USDC deposit address, or a new link key ("send it on")
  mode: 'wallet' | 'link' | 'exchange';  // exchange: swapped to USDC first (Lighthouse floor at the CoinGecko price)
  simulate?: boolean;              // default true
  skip?: string[];                 // exchange: mints already sold in this cash-out (the next step leaves them out)
};
export type HoldingSendResponse = {
  txBase64: string;
  sizeBytes: number;
  sweepLamports: number;
  moved: Array<{ mint: string; amountRaw: string }>;
  swap?: { mint: string; inRaw: string; floorUsdcRaw: string; expectedUsdcRaw: string; route: string };
  sim?: { ok: boolean; err?: string; unitsConsumed?: number };
  /** exchange: one tx per coin, then a last one (USDC on + leftover SOL). `remaining` counts this tx; ask again after
   *  each confirms. `unpriced`: mints with no CoinGecko price, left in the link. */
  step?: { kind: 'swap' | 'final'; remaining: number; unpriced: string[] };
};

/** GET /api/holding/<pk>?since=1 — HoldingResponse plus the claim that filled this kept key (from its dash:v1 memo).
 *  The UI prices "since you got it" with /api/cg/history at priceTs. Absent when no claim memo is found (e.g. a sent-on link). */
export type HoldingSince = { signature: string; giftPubkey: string; priceUsd: number; priceTs: number; blockTime?: number };
export type HoldingWithSinceResponse = HoldingResponse & { since?: HoldingSince | null };

// ---- Bank cash-out (Paj). The Paj key stays on the server.
/** GET /api/paj/banks — enabled: false hides the bank option (no key set). ngnPerUsd: Paj's sell rate, for "about ₦X". */
export type PajBanksResponse = { enabled: boolean; banks: Array<{ code: string; name: string }>; ngnPerUsd: number | null; mock?: boolean };
/** POST /api/paj/account — checks the account with the bank; `address` is the Solana address that pays it in naira. */
export type PajAccountRequest = { bankCode: string; accountNumber: string };
export type PajAccountResponse = { accountName: string; bank: string; last4: string; address: string };
