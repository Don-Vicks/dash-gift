// Dash for Seeker: a native client over the live Dash API (https://dashgift.vercel.app).
// The server builds every transaction and proxies CoinGecko, so no API key ships in this APK.
// The phone's wallet signs through Mobile Wallet Adapter; this app never sees a private key.
export const SITE = 'https://dashgift.vercel.app'
export const CHAIN = 'solana:mainnet' as const
export const RPC = 'https://api.mainnet-beta.solana.com'

// The web app's light tokens (app/globals.css, converted from oklch).
export const C = {
  paper: '#FBF6EC',
  card: '#FFFDF8',
  ink: '#1B2A22',
  muted: '#5A665F',
  line: '#E7DFCC',
  input: '#D9CFB8',
  green: '#0F6B45',
  greenSoft: '#E3EFE6',
  greenText: '#0C4F33',
  flap: '#0B5A39',
  gold: '#E8A317',
  goldSoft: '#FCEBC4',
  goldText: '#8A5A00',
  goldInk: '#5C3D00',
  spray: '#FF6B9A',
  spraySoft: '#F7E1DE',
  red: '#B42318',
  down: '#A23B2A',
}

// The web app's Spray skin ([data-skin="spray"]): a party at night.
export const P = {
  bg: '#150F1F',
  card: '#2A1F3B',
  fg: '#F4EEF7',
  muted: '#C9BDD6',
  pink: '#FF6B9A',
  plum: '#5B2A86',
  gold: '#F5C24B',
  line: '#3A2C50',
  input: '#4A3A63',
  flap: '#B4235A',
}

// Same faces as the web: Bricolage Grotesque for display, Inter for text, Fraunces for Spray titles.
// Embedded at build time by the expo-font plugin (app.json); on Android the family is the file name.
export const F = {
  display: 'Bricolage-ExtraBold',
  displayBold: 'Bricolage-Bold',
  displaySemi: 'Bricolage-SemiBold',
  text: 'Inter-Regular',
  medium: 'Inter-Medium',
  semi: 'Inter-SemiBold',
  bold: 'Inter-Bold',
  serif: 'Fraunces-Bold',
  serifSemi: 'Fraunces-SemiBold',
}
