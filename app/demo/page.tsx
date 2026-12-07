import type { Metadata } from 'next';
import { ClaimFlow } from '@/components/claim/ClaimFlow';

export const metadata: Metadata = {
  title: 'Try a demo gift',
  description: 'No wallet, no money. The real claim, simulated on Solana mainnet behind the same screens.',
};

// Same receiver screens, driven by /api/claim/plan with stand_in: true. No wallet, no money.
export default function DemoPage() {
  return <ClaimFlow mode="demo" from="Victor" message="Merry Christmas Mum" />;
}
