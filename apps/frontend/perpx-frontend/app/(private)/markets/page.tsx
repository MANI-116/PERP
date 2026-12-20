import { MarketsScreen } from '@/components/markets/MarketsScreen';

// Per request, like Trade: the shell reads the session cookie.
export const dynamic = 'force-dynamic';

export default function MarketsPage() {
  return <MarketsScreen />;
}
