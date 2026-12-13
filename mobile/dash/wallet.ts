// Signing goes through Mobile Wallet Adapter: the phone's wallet app (Seed Vault on Seeker, Phantom, Solflare,
// or Fake Wallet for testing) shows the transaction and signs it. This app never holds a private key.
import { VersionedTransaction, Transaction } from '@solana/web3.js'
import { Buffer } from 'buffer'

export function decodeTx(b64: string): VersionedTransaction | Transaction {
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'))
  try {
    return VersionedTransaction.deserialize(bytes)
  } catch {
    return Transaction.from(bytes)
  }
}

import { Connection, PublicKey } from '@solana/web3.js'
import { RPC } from './config'

const USDC_MINT = new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')
const rpc = new Connection(RPC, 'confirmed')

/** What the wallet holds, read before asking it to sign, so an empty wallet gets a plain message, not a failed send. */
export async function walletFunds(owner: PublicKey): Promise<{ usdcRaw: bigint; lamports: number }> {
  const [lamports, toks] = await Promise.all([
    rpc.getBalance(owner),
    rpc.getParsedTokenAccountsByOwner(owner, { mint: USDC_MINT }),
  ])
  const usdcRaw = toks.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount as string), 0n)
  return { usdcRaw, lamports }
}

export function shortfall(f: { usdcRaw: bigint; lamports: number }, need: { usdcRaw: bigint; lamports: number }): string | null {
  const lacks: string[] = []
  if (f.usdcRaw < need.usdcRaw) lacks.push(`$${(Number(need.usdcRaw - f.usdcRaw) / 1e6).toFixed(2)} more USDC`)
  if (f.lamports < need.lamports) lacks.push(`${((need.lamports - f.lamports) / 1e9).toFixed(4)} more SOL`)
  return lacks.length ? `Your wallet needs ${lacks.join(' and ')} for this. Nothing was sent. Top up, or switch on demo mode.` : null
}

/** Wallet and network errors in plain words. */
export function plainError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  if (/declin|reject|cancel/i.test(m)) return 'You cancelled in your wallet. Nothing was sent.'
  if (/not submitted|insufficient|debit/i.test(m)) return 'The network refused the payment, usually because the wallet is short of USDC or SOL. Nothing was sent.'
  if (/no wallet|ActivityNotFound/i.test(m)) return 'No Solana wallet app found on this phone. Install one (Seed Vault on Seeker, Phantom or Solflare), or use demo mode.'
  if (/network request failed|fetch|timeout/i.test(m)) return 'No connection to Dash right now. Check your internet and try again.'
  return m
}
