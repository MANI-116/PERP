'use client';

import { useContext, useMemo } from 'react';

import { LoginPrompt } from '@/components/LoginPrompt';
import { Disclosure } from '@/components/ui/Disclosure';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { useAccountOverview } from '@/hooks/useAccountOverview';
import { usePastOrders } from '@/hooks/usePastOrders';
import { useThrottledValue } from '@/hooks/useThrottledValue';
import { useTickers } from '@/hooks/useTickers';
import { ENGINE_PRICE_SCALE, formatSignedUnits, formatUnits } from '@/lib/format';
import { toHeldPosition } from '@/lib/portfolio/api';
import { STATUS_LABEL, type PastOrder } from '@/lib/portfolio/pastOrders';
import { formatQty } from '@/lib/portfolio/units';
import { accountValue, breakdownByMarket } from '@/lib/portfolio/value';
import { marketName } from '@/lib/trade/marketNames';
import { UserContext } from '@/providers/userState';

const usd = (value: bigint) => formatUnits(value, ENGINE_PRICE_SCALE, 2);
const signed = (value: bigint) => formatSignedUnits(value, ENGINE_PRICE_SCALE, 2);

function percentOfBps(bps: bigint): string {
  return `${(Number(bps) / 100).toFixed(1)}%`;
}

/** Account value, how it adds up, where it sits, and past orders. */
export function PortfolioScreen() {
  const { user } = useContext(UserContext);
  if (!user.isLoggedIn) return <LoginPrompt message="Log in to see your portfolio" />;
  return <Portfolio />;
}

function Portfolio() {
  const overview = useAccountOverview(true);
  const tickers = useTickers();
  const ready = overview.status === 'ready';
  const marketIds = useMemo(() => (ready ? overview.markets.map((m) => m.id) : null), [ready, overview.markets]);
  const past = usePastOrders(marketIds, true);

  const names = useMemo(
    () => Object.fromEntries(overview.markets.map((m) => [m.id, marketName(m.symbol)])),
    [overview.markets],
  );

  const account = useMemo(() => {
    const positions = overview.positions.map((p) => {
      const last = tickers[p.marketId]?.lastPrice;
      return toHeldPosition(p, last ? BigInt(last) : null);
    });
    return { available: overview.available, locked: overview.locked, positions };
  }, [overview.positions, overview.available, overview.locked, tickers]);

  const value = accountValue(account);
  const shares = breakdownByMarket(account);
  const shownTotal = useThrottledValue(ready ? usd(value.total) : null);

  if (overview.status === 'error') {
    return (
      <p role="alert" className="mx-auto max-w-[960px] pt-16 text-muted">
        Your account could not be loaded. Check your connection and refresh the page.
      </p>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[960px] pb-16 pt-[clamp(12px,3vw,44px)]">
      <h1 className="text-[17px] font-medium text-muted">Account value</h1>
      <div className="num-lg text-[clamp(44px,6vw,84px)] leading-[1.15]">
        {shownTotal === null ? '--' : <RollingNumber value={shownTotal} />}
      </div>
      <p className={`text-[17px] ${value.pnl < 0n ? 'text-short' : value.pnl > 0n ? 'text-long' : 'text-muted'}`}>
        {!ready
          ? 'Loading your account…'
          : account.positions.length === 0
            ? 'No open positions'
            : `${signed(value.pnl)} USDC on open positions${value.allPriced ? '' : ' (some markets have no price yet)'}`}
      </p>

      <div
        role="img"
        aria-label="Account value over time: not recorded yet"
        className="mt-8 flex h-[280px] items-center justify-center rounded-card border border-line px-6 text-center text-muted"
      >
        Account value over time is coming. It needs daily snapshots of each account, which the exchange does not record
        yet.
      </div>

      <Disclosure
        labels={{ closed: 'See how this adds up', open: 'Hide the breakdown' }}
        className="pt-[22px] [&>button]:mx-0"
      >
        <dl className="max-w-[440px] pb-1 pt-2 text-base">
          <Line term="Available" value={usd(value.available)} />
          <Line term="Held for open orders" value={usd(value.inOrders)} />
          <Line term="Margin in positions" value={usd(value.inPositions)} />
          <Line term="Profit on open positions" value={signed(value.pnl)} />
          <div className="mt-2 flex justify-between border-t border-control-line pt-3 font-semibold">
            <dt>Account value</dt>
            <dd>{usd(value.total)}</dd>
          </div>
        </dl>
      </Disclosure>

      {shares.length > 0 && (
        <section className="pt-[52px]">
          <h2 className="num-lg pb-3 text-2xl">By market</h2>
          <ul>
            {shares.map((row) => (
              <li key={row.marketId} className="flex min-h-[72px] items-center gap-4 border-t border-line">
                <div className="min-w-0 flex-1">
                  <div className="text-lg font-medium">{names[row.marketId]?.name ?? 'Market'}</div>
                  <div className="text-sm text-muted">{percentOfBps(row.shareBps)} of your account</div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-medium">{usd(row.value)}</div>
                  <div className={`text-sm ${row.pnl < 0n ? 'text-short' : 'text-long'}`}>{signed(row.pnl)}</div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="pt-[52px]">
        <h2 className="num-lg pb-3 text-2xl">Past orders</h2>
        {past.status === 'loading' ? (
          <p className="text-muted">Loading past orders…</p>
        ) : past.status === 'error' ? (
          <p role="alert" className="text-muted">
            Past orders could not be loaded.
          </p>
        ) : past.orders.length === 0 ? (
          <p className="text-muted">No past orders yet. Orders appear here once they fill or are cancelled.</p>
        ) : (
          <ul>
            {past.orders.map((order) => (
              <PastOrderRow key={order.id} order={order} name={names[order.marketId]} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Line({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-[5px]">
      <dt className="text-muted">{term}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

function PastOrderRow({ order, name }: { order: PastOrder; name?: { name: string; ticker: string } }) {
  const long = order.side === 'LONG';
  const what = `${long ? 'Long' : 'Short'}, ${order.type === 'LIMIT' ? 'limit' : 'market'}, ${DATE.format(order.createdAt)}`;
  const size = `${formatQty(order.qty)} ${name?.ticker ?? ''}`.trim();
  const detail =
    order.status === 'partly-filled'
      ? `${STATUS_LABEL[order.status]}: ${formatQty(order.filled)} of ${size}`
      : `${STATUS_LABEL[order.status]}`;

  return (
    <li className="flex min-h-[72px] items-center justify-between gap-4 border-t border-line">
      <div className="min-w-0">
        <div className="text-lg font-medium">{name?.name ?? 'Market'}</div>
        <div className={`text-sm ${long ? 'text-long' : 'text-short'}`}>{what}</div>
      </div>
      <div className="text-right">
        <div className="text-lg font-medium">
          {size}
          {order.price !== null && <span className="text-muted"> at {usd(order.price)}</span>}
        </div>
        <div className="text-sm text-muted">{detail}</div>
      </div>
    </li>
  );
}
