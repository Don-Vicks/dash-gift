// Sender-side checks before any wallet prompt: what's in the wallet, what this Dash needs, and plain-words errors.
// Browser-safe. Reads with getMultipleAccountsInfo only (some public RPCs refuse the token-balance methods).
import { PublicKey, type Connection } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { CU_PRICE_MICROLAMPORTS, GIFT_SOL_LAMPORTS, RENT_EXEMPT_SYSTEM_MIN, TOKEN_ACCOUNT_RENT } from '@/lib/solana/constants';
import { USDC, tokenAmountFromData } from '@/lib/solana/state';

/** Network fee per transaction, with room: 5,000 base + priority (≤ 400k CU × CU price). */
const TX_FEE_LAMPORTS = 5_000 + Math.ceil((400_000 * CU_PRICE_MICROLAMPORTS) / 1e6);

/**
 * SOL a Dash costs the sender: the SOL that rides in each gift (its claim costs), the gift's dollar-account rent
 * (back to whoever empties the gift), the network fee, and the wallet's own rent-exempt minimum.
 */
export function solNeeded(gifts = 1, txs = 1, perGift = GIFT_SOL_LAMPORTS): number {
  return gifts * (perGift + TOKEN_ACCOUNT_RENT) + txs * TX_FEE_LAMPORTS + RENT_EXEMPT_SYSTEM_MIN;
}
/** SOL the sender spends on a Dash (what we show as the fee): solNeeded minus the wallet's own minimum. */
export const solCost = (gifts = 1, txs = 1, perGift = GIFT_SOL_LAMPORTS) => solNeeded(gifts, txs, perGift) - RENT_EXEMPT_SYSTEM_MIN;

export interface SenderFunds { usdcRaw: bigint; lamports: number }

export async function readSenderFunds(conn: Connection, owner: PublicKey): Promise<SenderFunds> {
  const ata = getAssociatedTokenAddressSync(USDC, owner, true);
  const [w, a] = await conn.getMultipleAccountsInfo([owner, ata]);
  return { usdcRaw: tokenAmountFromData(a?.data) ?? 0n, lamports: w?.lamports ?? 0 };
}

const usd = (raw: bigint | number) => `$${(Number(raw) / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sol = (l: number) => `${(l / 1e9).toLocaleString('en-US', { maximumFractionDigits: 4 })} SOL`;

/** Plain-words shortfall lines, or [] when the wallet has enough. `what` names the thing ("this gift", "this spray"). */
export function fundsShortfall(have: SenderFunds, need: { usdcRaw: bigint; lamports: number }, what = 'this gift'): string[] {
  const out: string[] = [];
  if (have.usdcRaw < need.usdcRaw) out.push(`You have ${usd(have.usdcRaw)} USDC; ${what} needs ${usd(need.usdcRaw)}.`);
  if (have.lamports < need.lamports) out.push(`You have ${sol(have.lamports)}; you need about ${sol(need.lamports)} for network fees.`);
  return out;
}

export const formatFunds = (f: SenderFunds) => `${usd(f.usdcRaw)} USDC · ${sol(f.lamports)}`;

/** An error whose message is already written for the sender. */
export class SenderError extends Error {}

/** Turn anything a wallet, RPC or our API throws into one calm sentence. Raw wallet text never reaches the sender. */
export function friendlySendError(e: unknown, opts: { signed?: boolean } = {}): string {
  if (e instanceof SenderError) return e.message;
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/reject|cancel|declin|denied|closed/i.test(msg)) return 'You cancelled in your wallet. Nothing was sent.';
  if (/insufficient|not enough|debit an account|prior credit|0x1\b/i.test(msg)) {
    return "Your wallet doesn't have enough USDC or SOL for this. Nothing was sent.";
  }
  if (opts.signed) return "We couldn't confirm it yet. Check My Dashes in a minute; the link is saved there.";
  if (/blockhash|expired|timed? ?out/i.test(msg)) return 'That took too long, so nothing was sent. Try again.';
  if (/not ?connected|not ?ready|WalletNotReady|WalletNotConnected/i.test(msg)) return "Your wallet isn't connected. Connect it and try again.";
  return "Your wallet couldn't send this, so nothing was sent. Try again in a minute.";
}

/** Open this page inside the Phantom app (phones have no wallet extension). */
export const phantomBrowseUrl = (url: string, origin: string) =>
  `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(origin)}`;
export const GET_PHANTOM_URL = 'https://phantom.com/download';
export const isPhone = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
