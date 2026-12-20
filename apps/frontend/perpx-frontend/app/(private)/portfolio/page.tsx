import type { Metadata } from 'next';

import { PortfolioScreen } from '@/components/portfolio/PortfolioScreen';

export const metadata: Metadata = { title: 'Portfolio — PerpX' };

/** The private layout has already verified the session; the screen asks visitors to log in. */
export default function PortfolioPage() {
  return <PortfolioScreen />;
}
