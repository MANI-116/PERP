import type { Metadata } from 'next';

import { WalletScreen } from '@/components/wallet/WalletScreen';

export const metadata: Metadata = { title: 'Wallet — PerpX' };

/** The private layout has already verified the session; the screen asks visitors to log in. */
export default function WalletPage() {
  return <WalletScreen />;
}
