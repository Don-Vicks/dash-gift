import type { Metadata } from 'next';
import { WalletProvider } from '@/components/WalletProvider';
import { SpraySkin } from '@/components/spray/SpraySkin';
import { SpraySetup } from '@/components/spray/SpraySetup';
import { SprayDemo } from '@/components/spray/SprayDemo';

export const metadata: Metadata = { title: 'Spray at the party' };

type Search = Promise<Record<string, string | string[] | undefined>>;

// /spray?demo=1 is the zero-funds party screen: simulated guests, no wallet, no transactions.
export default async function SprayPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  if (sp.demo === '1') return <SpraySkin><SprayDemo /></SpraySkin>;
  return <WalletProvider><SpraySkin><SpraySetup /></SpraySkin></WalletProvider>;
}
