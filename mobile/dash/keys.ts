// Gift and Spray keys, the same scheme as the web app (lib/solana/gift.ts, lib/solana/spray.ts):
//   gift key  = Keypair.fromSeed(seed), link /g/<pk>?f&m&n#<base58 seed>
//   envelope  = Keypair.fromSeed(seed), share i = Keypair.fromSeed(sha256(seed ‖ u8 i))
// The seed is made on this phone and only leaves it inside the link's #fragment.
import 'react-native-get-random-values'
import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { sha256 } from '@noble/hashes/sha2.js'
import { SITE } from './config'

export function newSeed(): Uint8Array {
  const s = new Uint8Array(32)
  crypto.getRandomValues(s)
  return s
}
export const keyFromSeed = (seed: Uint8Array) => Keypair.fromSeed(seed)

export function shareSeed(seed: Uint8Array, i: number): Uint8Array {
  const b = new Uint8Array(33)
  b.set(seed, 0)
  b[32] = i
  return sha256(b)
}
export const sharePubkeys = (seed: Uint8Array, n: number) =>
  Array.from({ length: n }, (_, i) => Keypair.fromSeed(shareSeed(seed, i)).publicKey.toBase58())

function q(meta: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(meta)) if (v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export function giftLink(seed: Uint8Array, meta: { from?: string; message?: string; ngn?: number }): string {
  const pk = keyFromSeed(seed).publicKey.toBase58()
  return `${SITE}/g/${pk}${q({ f: meta.from?.slice(0, 40), m: meta.message?.slice(0, 120), n: meta.ngn ? Math.round(meta.ngn) : undefined })}#${bs58.encode(seed)}`
}

export function sprayLink(seed: Uint8Array, meta: { host?: string; message?: string; ngn?: number; shares: number }, tv = false): string {
  const env = keyFromSeed(seed).publicKey.toBase58()
  return `${SITE}/s/${env}${q({ f: meta.host?.slice(0, 40), m: meta.message?.slice(0, 80), n: meta.ngn ? Math.round(meta.ngn) : undefined, c: meta.shares, tv: tv ? 1 : undefined })}#${bs58.encode(seed)}`
}

export function giftShareText(link: string, ngn: number, message?: string): string {
  const msg = message?.trim()
  const lead = msg ? (/[.!?]$/.test(msg) ? `${msg} ` : `${msg}. `) : ''
  return `${lead}I sent you ₦${Math.round(ngn).toLocaleString('en-US')} on Dash. Open it and choose what to keep it as: dollars, gold, Apple shares (digital) and more. ${link}`
}

export function sprayShareText(link: string, host: string, ngn: number, shares: number, message?: string): string {
  const msg = message?.trim()
  const reason = msg ? ` for ${msg}${/[.!?]$/.test(msg) ? '' : '!'}` : '!'
  return `${host || 'Someone'} is spraying ₦${Math.round(ngn).toLocaleString('en-US')}${reason} ${shares} shares, first come first served. Open it, type your name and catch one: ${link}`
}
