// Shared contracts between lib/solana (core), lib/coingecko (data) and app/ (UI).
// Change only by agreement: three builders code against this file in parallel.

export type Cluster = 'mainnet-beta';

/** A gift choice shown on the claim screen. */
export interface Pick {
  id: string;               // 'usdc' | 'sol' | 'aaplx' | ... or a mint for "paste any token"
  label: string;            // plain words: "Dollars", "Solana coin", "Apple shares (digital)"
  symbol: string;           // USDC, SOL, AAPLx
  mint: string;             // base58 mint (wSOL mint for SOL)
  decimals: number;
  tokenProgram: 'spl' | 'token-2022';
  coingeckoId?: string;     // e.g. 'usd-coin', 'solana'
  tier: 'A' | 'B';          // A = issuer-backed allowlist, B = community token
  shelf: 'dollars' | 'coins' | 'stocks' | 'gold' | 'tbills' | 'other';
}

/** CoinGecko-derived quote for one pick, at one moment. */
export interface PickQuote {
  pickId: string;
  priceUsd: number;         // per UI token
  priceNgn: number;         // per UI token, CoinGecko reference rate
  change7dPct?: number;
  sparkline7d?: number[];   // USD prices
  poolAddress?: string;
  source: 'coingecko' | 'fixture';   // 'coingecko' only when the USD price and the naira rate are both live
  ts: number;               // unix seconds, of the USD price
  priceSource?: 'coingecko' | 'fixture';  // where the USD price came from
  priceTs?: number;
  rateSource?: 'coingecko' | 'fixture';   // where the naira rate came from
  rateTs?: number;
}

export interface NairaRates {
  referenceNgnPerUsd: number;  // CoinGecko simple/price usd-coin → ngn
  streetNgnPerUsd?: number;    // Luno USDT/NGN via CoinGecko tickers
  source: 'coingecko' | 'fixture';
  ts: number;
}

/** "Safe to gift" badge, one plain-English line per check. */
export interface BadgeLine { ok: boolean; text: string; code: string }
export interface SafetyBadge {
  mint: string;
  verdict: 'safe' | 'explained' | 'refused';   // explained = Tier A with live authorities
  tier: 'A' | 'B';
  lines: BadgeLine[];
  reasonCodes: string[];    // e.g. ['MINT_AUTHORITY_LIVE','TOP10_OVER_50']
  source: 'coingecko' | 'fixture';
  facts?: BadgeFacts;       // CoinGecko's own numbers behind the lines, for display only (never changes the verdict)
}
export interface BadgeFacts {
  holders?: number;         // wallets holding it
  top10Pct?: number;        // % held by the top 10 wallets
  poolUsd?: number;         // money in its biggest pool, USD
  vol24hUsd?: number;       // traded in that pool in the last 24 hours, USD
  onCoinGecko: boolean;     // has a CoinGecko coin page (coingecko_coin_id)
}

/** What the link fragment decodes to. */
export interface GiftLink {
  giftPubkey: string;       // in the path: /g/<giftPubkey>
  seed: Uint8Array;         // 32 bytes, in the fragment (#), base58
  pin?: boolean;            // Tier 2: key = scrypt(seed + PIN)
}

/** On-chain state of a gift key. */
export interface GiftState {
  giftPubkey: string;
  usdcRaw: bigint;          // 6 decimals
  lamports: number;
  claimed: boolean;         // true when USDC account closed / empty and lamports 0
}

/** Input to the claim builder. */
export interface ClaimRequest {
  giftPubkey: string;
  receiver: string;         // wallet, or the new link key for keep-in-link
  pick: Pick;
  usdcRaw: bigint;          // amount to swap (whole gift)
  priceUsd: number;         // CoinGecko price per UI token, at quote time
  priceTs: number;
  tolerancePct?: number;    // default 1.5
  mode?: 'delta' | 'abs';   // Lighthouse pattern; default delta, falls back to abs
}

export interface ClaimPlan {
  floorRaw: bigint;         // enforced by Lighthouse, raw units (scaled-UI adjusted)
  floorUi: number;
  expectedOutRaw: bigint;   // Jupiter quote outAmount
  route: string;            // "Whirlpool", "BisonFi + Whirlpool"
  sizeBytes: number;
  memo: string;             // dash:v1:<giftPk>:<floorRaw>:<cgPriceUsd>:<cgTs>:<poolAddr>
  txBase64: string;         // unsigned v0 tx, gift key is fee payer
}

export interface SimResult {
  ok: boolean;
  err?: string;
  code?: 'PRICE_MOVED' | 'EMPTY_GIFT' | 'OVERSIZE' | 'COMPUTE' | 'OTHER';
  unitsConsumed?: number;
  receivedRaw?: bigint;
  /** Gift key's lamports after the simulated claim (0 when the account is gone). */
  giftPostLamports?: number;
  /** Gift key's USDC after the simulated claim (0 when its USDC account was closed). */
  giftPostUsdcRaw?: bigint;
  logs?: string[];
}
