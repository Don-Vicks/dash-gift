// The sender's Dashes and Sprays, kept on this phone only (like the web app's localStorage).
// A gift's seed is saved BEFORE the wallet signs, so a crash can't lose the money.
import AsyncStorage from '@react-native-async-storage/async-storage'

export type MyDash = {
  kind: 'gift'
  id: string // gift pubkey
  link: string
  ngn: number
  usdcRaw: string
  from: string
  to?: string // who it's for (Mum), shown on this phone only
  message?: string
  createdAt: number
  status: 'signing' | 'sent' | 'opened' | 'failed'
  signature?: string
  demo?: boolean
}
export type MySpray = {
  kind: 'spray'
  id: string // envelope pubkey
  link: string
  tvLink: string
  ngn: number
  shares: number
  host: string
  message?: string
  createdAt: number
  status: 'signing' | 'sent' | 'failed'
  caught?: number
  signatures?: string[]
  demo?: boolean
}
export type Item = MyDash | MySpray

const KEY = 'dash.items.v1'
const NAME = 'dash.name.v1'

export async function listItems(): Promise<Item[]> {
  try {
    const v = await AsyncStorage.getItem(KEY)
    return v ? (JSON.parse(v) as Item[]) : []
  } catch {
    return []
  }
}
export async function upsertItem(item: Item): Promise<void> {
  const all = await listItems()
  const i = all.findIndex((x) => x.id === item.id && x.kind === item.kind)
  if (i >= 0) all[i] = item
  else all.unshift(item)
  await AsyncStorage.setItem(KEY, JSON.stringify(all.slice(0, 100)))
}
export async function patchItem(kind: Item['kind'], id: string, patch: Partial<Item>): Promise<void> {
  const all = await listItems()
  const i = all.findIndex((x) => x.id === id && x.kind === kind)
  if (i < 0) return
  all[i] = { ...all[i], ...patch } as Item
  await AsyncStorage.setItem(KEY, JSON.stringify(all))
}
export const getName = async () => (await AsyncStorage.getItem(NAME)) ?? ''
export const setName = (n: string) => AsyncStorage.setItem(NAME, n)
