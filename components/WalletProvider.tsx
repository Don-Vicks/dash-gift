'use client';
// Wallet Adapter for the sender side and the receiver's "I already have Phantom" path only.
// The receiver's default path (keep it in this link) never touches a wallet.
import { useMemo, type ReactNode } from 'react';
import { ConnectionProvider, WalletProvider as AdapterWalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { PUBLIC_RPCS } from '@/lib/solana/constants';
import '@solana/wallet-adapter-react-ui/styles.css';

const ENDPOINT = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || PUBLIC_RPCS[0];

/**
 * `phantomOnly` is used on /g (the receiver page): only the Phantom adapter, so no extra wallet SDKs load there.
 * Senders get Phantom + Solflare (and any Wallet Standard wallet the browser exposes).
 */
export function WalletProvider({ children, phantomOnly = false }: { children: ReactNode; phantomOnly?: boolean }) {
  const wallets = useMemo(
    () => (phantomOnly ? [new PhantomWalletAdapter()] : [new PhantomWalletAdapter(), new SolflareWalletAdapter()]),
    [phantomOnly],
  );
  return (
    <ConnectionProvider endpoint={ENDPOINT} config={{ commitment: 'confirmed' }}>
      <AdapterWalletProvider wallets={wallets} autoConnect={!phantomOnly}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </AdapterWalletProvider>
    </ConnectionProvider>
  );
}
