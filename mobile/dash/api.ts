import { SITE } from './config'

export type NairaRates = { referenceNgnPerUsd: number; streetNgnPerUsd?: number; source: 'coingecko' | 'fixture'; ts: number }
export type PickQuote = { pickId: string; priceUsd: number; priceNgn: number; change7dPct?: number; sparkline7d?: number[]; source: 'coingecko' | 'fixture'; ts: number }
export type GiftState = { giftPubkey: string; usdcRaw: string; lamports: number; claimed: boolean; history?: 'never-funded' | 'opened' | 'taken-back' }
export type SprayState = {
  envelope: string; n: number; found: boolean; totalRaw: string; leftRaw: string; ngnPerUsd?: number
  shares: { index: number; pubkey: string; usdcRaw: string; status: 'funded' | 'caught' | 'reclaimed' | 'empty'; name?: string }[]
}

async function call<T>(path: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const r = await fetch(`${SITE}${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.json ? { 'content-type': 'application/json' } : undefined,
    body: init?.json ? JSON.stringify(init.json) : undefined,
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Dash server said ${r.status}`)
  return body as T
}

export const getRates = () => call<NairaRates>('/api/cg/rates')
export const getQuotes = (ids: string[]) => call<{ quotes: PickQuote[] }>(`/api/cg/quotes?ids=${ids.join(',')}`)
export const getGift = (pk: string) => call<GiftState>(`/api/gift/${pk}`)
export const getSpray = (env: string, n: number) => call<SprayState>(`/api/spray/${env}?n=${n}`)
export const sendBuild = (req: { sender: string; giftPubkey: string; usdcRaw: string }) =>
  call<{ txBase64: string; feeLamports: number }>('/api/send/build', { method: 'POST', json: req })
export const sprayBuild = (req: { sender: string; envelopePubkey: string; sharePubkeys: string[]; usdcTotalRaw: string; split: 'equal' | 'lucky' }) =>
  call<{ txsBase64: string[]; amountsRaw: string[]; minShareRaw: string; lamportsPerShare: number; feeLamports: number }>('/api/spray/build', { method: 'POST', json: req })

export function usdToUsdcRaw(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return '0'
  return BigInt(Math.floor(usd * 1_000_000)).toString(10)
}

export const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-US')}`
