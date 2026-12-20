import type { Metadata } from 'next';

import { RiskScreen } from '@/components/risk/RiskScreen';

export const metadata: Metadata = { title: 'Crash simulator — PerpX' };

/**
 * Open to everyone: the private layout reads the session but does not require one. Logged out, or while the
 * backend sleeps, the simulator runs on sample positions.
 */
export default function RiskPage() {
  return <RiskScreen />;
}
