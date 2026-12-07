import { WalletProvider } from '@/components/WalletProvider';
import { Home } from '@/components/send/Home';

export default function Page() {
  return (
    <WalletProvider>
      <Home />
    </WalletProvider>
  );
}
