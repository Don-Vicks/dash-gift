import { SolanaCluster } from '@wallet-ui/react-native-web3js'

// Dash runs on Solana mainnet: the live Dash server builds mainnet transactions (USDC, Jupiter, Lighthouse).
export class AppConfig {
  static name = 'Dash'
  static uri = 'https://dashgift.vercel.app'
  static networks: SolanaCluster[] = [{ id: 'solana:mainnet', label: 'Mainnet', url: 'https://api.mainnet-beta.solana.com' }]
}
