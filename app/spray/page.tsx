import type { Metadata } from 'next';
import { WalletProvider } from '@/components/WalletProvider';
import { SpraySkin } from '@/components/spray/SpraySkin';
import { SpraySetup } from '@/components/spray/SpraySetup';

export const metadata: Metadata = { title: 'Spray at the party' };

export default function SprayPage() {
  return <WalletProvider><SpraySkin><SpraySetup /></SpraySkin></WalletProvider>;
}
