// Single source of truth for addresses. Checked on mainnet 7 Dec 2026.
import type { Pick } from '@/lib/types';

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'; // classic SPL, 6 decimals
export const WSOL_MINT = 'So11111111111111111111111111111111111111112';
export const LIGHTHOUSE_PROGRAM = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'; // upgrade authority None
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

/** Lamports sent with each gift: ATA rent (Token-2022), memory PDA, priority fee. */
export const GIFT_SOL_LAMPORTS = 6_000_000; // 0.006 SOL
/** The largest single Dash a sender can make, in naira. The preview card also uses it to refuse non-gift wallets. */
export const MAX_GIFT_NGN = 2_000_000;
/** Rent-exempt minimum for a 0-data system account (checked 7 Dec 2026). */
export const RENT_EXEMPT_SYSTEM_MIN = 650_240;
/**
 * SOL carried by each Spray share (0.0045). A guest's claim spends at most ~0.0039 SOL before its closes refund rent
 * (simulated 8 Dec 2026: PAXG = 2 Token-2022 accounts of 187 B + Lighthouse memory + fee; xStocks ~0.0038; USDC/SOL
 * ~0.0022). A heavy route's larger compute limit adds at most 22,000 lamports of fee. Whatever is left, plus the share's closed dollar account, goes with the share to the guest.
 */
export const SPRAY_SHARE_SOL_LAMPORTS = 4_500_000;
/** Compute limit for light claims, and the least a claim ever asks for. */
export const CU_LIMIT = 300_000;
/**
 * Heavy routes (PAXG through BisonFi + Whirlpool, 2 hops) need more than CU_LIMIT. A claim is first simulated at this
 * limit, then asks for what it used plus CU_HEADROOM, never less than CU_LIMIT. Most a claim can pay in priority fee:
 * 1.4M CU x 20k micro-lamports = 28,000 lamports.
 */
export const CU_SIM_LIMIT = 1_400_000;
export const CU_HEADROOM = 1.2;
export const DEFAULT_TOLERANCE_PCT = 1.5;
export const TX_SIZE_LIMIT = 1232;

/** Showcase gift for the zero-funds judge path. Public key only; Victor holds the key. Fill in once funded. */
export const SHOWCASE_GIFT_PUBKEY = process.env.NEXT_PUBLIC_SHOWCASE_GIFT ?? '';
/** SOL-rich wallet used only as a simulation stand-in when no showcase gift is set (sigVerify:false). */
export const SIM_STANDIN_WALLET = 'H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS';

export const PUBLIC_RPCS = ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'];

/** Tier A presets (issuer-backed allowlist). Gold and T-bills are Tier 2 shelves. */
export const PRESETS: Pick[] = [
  { id: 'usdc', label: 'Dollars', symbol: 'USDC', mint: USDC_MINT, decimals: 6, tokenProgram: 'spl', coingeckoId: 'usd-coin', tier: 'A', shelf: 'dollars' },
  { id: 'sol', label: 'Solana coin', symbol: 'SOL', mint: WSOL_MINT, decimals: 9, tokenProgram: 'spl', coingeckoId: 'solana', tier: 'A', shelf: 'coins' },
  { id: 'aaplx', label: 'Apple shares (digital)', symbol: 'AAPLx', mint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', decimals: 8, tokenProgram: 'token-2022', tier: 'A', shelf: 'stocks' },
  { id: 'tslax', label: 'Tesla shares (digital)', symbol: 'TSLAx', mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', decimals: 8, tokenProgram: 'token-2022', tier: 'A', shelf: 'stocks' },
  { id: 'nvdax', label: 'Nvidia shares (digital)', symbol: 'NVDAx', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', decimals: 8, tokenProgram: 'token-2022', tier: 'A', shelf: 'stocks' },
  { id: 'spyx', label: 'S&P 500 (digital)', symbol: 'SPYx', mint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', decimals: 8, tokenProgram: 'token-2022', tier: 'A', shelf: 'stocks' },
];

// Decimals and owning programs checked on chain 7 Dec 2026: GLDx 8 / Token-2022, PAXG 6 / Token-2022, USDY 6 / SPL.
export const SHELF_EXTRAS: Pick[] = [
  { id: 'gldx', label: 'Gold (digital)', symbol: 'GLDx', mint: 'Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re', decimals: 8, tokenProgram: 'token-2022', tier: 'A', shelf: 'gold' },
  { id: 'paxg', label: 'Gold, PAX Gold', symbol: 'PAXG', mint: '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW', decimals: 6, tokenProgram: 'token-2022', coingeckoId: 'pax-gold', tier: 'A', shelf: 'gold' },
  { id: 'usdy', label: 'US Treasury bills (USDY)', symbol: 'USDY', mint: 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6', decimals: 6, tokenProgram: 'spl', coingeckoId: 'ondo-us-dollar-yield', tier: 'A', shelf: 'tbills' },
];

/** Known fakes for the refusal demo. */
export const DEMO_FAKES = {
  fakePaxg: '8C9eVFUMvLQNFx3m9S9Fn5fHSMFjsyX17mawN7AWXegs',
};

// ---- Appended by the Solana core builder ----
/** Priority fee for claim/reclaim txs (micro-lamports per CU). 300k CU x 20k = 6,000 lamports; a heavy route up to 28,000. */
export const CU_PRICE_MICROLAMPORTS = 20_000;
/** Rent for a 165-byte SPL token account (USDC ATA, wSOL ATA), checked 8 Dec 2026 (was 2,039,280 before the rent cut).
 *  Estimates use this; claims read the live figure from the RPC. */
export const TOKEN_ACCOUNT_RENT = 1_488_440;
/** Lighthouse custom error for a failed assertion (0x1771). */
export const LIGHTHOUSE_ASSERTION_FAILED = 6001;
/** Jupiter v6 aggregator. Its custom error 6001 (0x1771) is SlippageToleranceExceeded: the price moved. */
export const JUPITER_V6_PROGRAM = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
export const JUPITER_SLIPPAGE_EXCEEDED = 6001;
/** Seconds a claim quote stays valid in the UI. */
export const QUOTE_LOCK_SECONDS = 30;
