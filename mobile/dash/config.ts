// Dash for Seeker: a native client over the live Dash API (https://dashgift.vercel.app).
// The server builds every transaction and proxies CoinGecko, so no API key ships in this APK.
// The phone's wallet signs through Mobile Wallet Adapter; this app never sees a private key.
export const SITE = 'https://dashgift.vercel.app'
export const CHAIN = 'solana:mainnet' as const
export const RPC = 'https://api.mainnet-beta.solana.com'

export const C = {
  paper: '#FBF6EC',
  card: '#FFFDF8',
  ink: '#1B2A22',
  muted: '#5A665F',
  line: '#E4DCCB',
  green: '#0F6B45',
  greenSoft: '#E3EFE6',
  gold: '#E8A317',
  goldSoft: '#FCEBC4',
  goldText: '#8A5A00',
  spray: '#B8322A',
  spraySoft: '#F7E1DE',
  red: '#B3261E',
}
