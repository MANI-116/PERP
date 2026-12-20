'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';

import { HeaderSlot } from '@/components/shell/HeaderSlot';
import { PriceChart } from '@/components/ui/PriceChart';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { SegmentedToggle } from '@/components/ui/SegmentedToggle';
import { requestBalanceRefresh, useAvailableBalance } from '@/hooks/useAvailableBalance';
import { useCandles } from '@/hooks/useCandles';
import { useThrottledValue } from '@/hooks/useThrottledValue';
import { useTickers } from '@/hooks/useTickers';
import { useOrderBook } from '@/hooks';
import { useTradeAccount } from '@/hooks/useTradeAccount';
import { rangeChange, toChartPoints, windowPoints } from '@/lib/chartData';
import { CHART_RANGE_ORDER, CHART_RANGES, type ChartRange } from '@/lib/chartRanges';
import { ENGINE_PRICE_SCALE, formatScaled, formatSignedPercent } from '@/lib/format';
import type { BookTop } from '@/lib/trade/limitOrder';
import { marketName } from '@/lib/trade/marketNames';
import { INITIAL_ORDER_FORM, pickBookPrice, type OrderFormState } from '@/lib/trade/orderForm';
import type { BackendMarket } from '@/types';
import { OpenOrdersList } from './OpenOrdersList';
import { OrderBookPanel } from './OrderBookPanel';
import { OrderCard } from './OrderCard';
import { PositionsList } from './PositionsList';

type View = 'simple' | 'pro';

const VIEW_KEY = 'perpx.trade.view';
const VIEWS = [
  { value: 'simple', label: 'Simple' },
  { value: 'pro', label: 'Pro' },
] as const;

const VIEW_EVENT = 'perpx:trade-view';

// The view is remembered between visits in localStorage; reading it through useSyncExternalStore keeps the
// server render ("simple") and the first client render in agreement, and switching never navigates.
function readView(): View {
  return window.localStorage.getItem(VIEW_KEY) === 'pro' ? 'pro' : 'simple';
}
function saveView(view: View) {
  window.localStorage.setItem(VIEW_KEY, view);
  window.dispatchEvent(new Event(VIEW_EVENT));
}
function subscribeToView(onChange: () => void) {
  window.addEventListener(VIEW_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(VIEW_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

const EASE = 'cubic-bezier(.2,.8,.2,1)';
const MOVE = `0.7s ${EASE}`;

function usdNumber(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Trade, in one component for both views. Switching Simple / Pro only changes a flag: nothing navigates or
 * unmounts, so typed values stay (U4).
 */
export function TradeScreen({ market, isLoggedIn }: { market: BackendMarket; isLoggedIn: boolean }) {
  const names = marketName(market.symbol);
  const view = useSyncExternalStore(subscribeToView, readView, () => 'simple' as View);
  const pro = view === 'pro';
  const [range, setRange] = useState<ChartRange>('day');
  const [hover, setHover] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [order, setOrder] = useState<OrderFormState>(INITIAL_ORDER_FORM);

  function changeView(next: View) {
    setHover(null);
    saveView(next);
  }

  const spec = CHART_RANGES[range];
  const { candles } = useCandles(market.id, spec.timeframe);
  const tickers = useTickers();
  const ticker = tickers[market.id];
  const balance = useAvailableBalance(isLoggedIn);
  const account = useTradeAccount(market.id, isLoggedIn);
  // One book subscription for both views: Pro shows it, and both use its best prices for limit and market rules.
  const orderBook = useThrottledValue(useOrderBook(market.id));
  const book = useMemo(() => bookTop(orderBook.state === 'loaded' ? orderBook.orderbook : null), [orderBook]);

  const allPoints = useMemo(() => toChartPoints(candles), [candles]);
  const windowed = useMemo(() => windowPoints(allPoints, spec.spanMs), [allPoints, spec.spanMs]);
  // A quiet market may have no trades in the window yet; then show what there is.
  const points = windowed.length > 0 ? windowed : allPoints;
  const phrase = windowed.length > 0 ? spec.phrase : 'since the first trade';

  const lastCandle = candles.at(-1);
  const rawLive = lastCandle ? BigInt(lastCandle.close) : ticker?.lastPrice ? BigInt(ticker.lastPrice) : null;
  const livePrice = useThrottledValue(rawLive);

  const change = rangeChange(points);
  const shownValue = hover ?? (livePrice !== null ? Number(livePrice) / ENGINE_PRICE_SCALE : null);
  const shownChange =
    hover !== null && points[0] ? ((hover - points[0].open) / points[0].open) * 100 : (change?.pct ?? null);

  const rules = {
    mmr: BigInt(market.mmr),
    takerRate: BigInt(market.takerRate),
    makerRate: BigInt(market.makerRate),
    feeScale: BigInt(market.scale),
  };

  const marketsById = useMemo(() => {
    const map: Record<string, { name: string; ticker: string; price: bigint | null }> = {};
    for (const t of Object.values(tickers)) {
      map[t.marketId] = { ...marketName(t.symbol), price: t.lastPrice ? BigInt(t.lastPrice) : null };
    }
    map[market.id] = { ...names, price: livePrice };
    return map;
  }, [tickers, market.id, names, livePrice]);

  function afterChange(message: string) {
    setNote(message);
    requestBalanceRefresh();
    account.refresh();
  }

  return (
    <div
      className="mx-auto w-full pb-16 pt-[clamp(12px,2.6vw,36px)]"
      style={{ maxWidth: pro ? 1368 : 1240, transition: `max-width ${MOVE}` }}
    >
      <HeaderSlot>
        <SegmentedToggle label="View" options={VIEWS} value={view} onChange={changeView} />
      </HeaderSlot>

      <div className="flex flex-wrap gap-y-10">
        <section aria-label={`${names.ticker} price`} className="min-w-0" style={{ flex: '999 1 340px' }}>
          <div className="relative">
            <h1 className="text-[17px] font-medium">
              <a href="/markets" className="hover:text-accent">
                {names.name}
              </a>
            </h1>
            <div
              className="num-lg leading-[1.15]"
              style={{ fontSize: pro ? 44 : 'clamp(44px, 5.4vw, 76px)', transition: `font-size ${MOVE}` }}
            >
              {shownValue === null ? '--' : <RollingNumber value={usdNumber(shownValue)} />}
            </div>
            <p className={`text-[17px] ${shownChange !== null && shownChange < 0 ? 'text-short' : 'text-long'}`}>
              {shownChange === null
                ? 'No trades yet'
                : `${formatSignedPercent(shownChange)} ${hover !== null ? 'at this point' : phrase}`}
            </p>

            <dl
              className="flex flex-wrap gap-x-7 gap-y-2.5 lg:absolute lg:right-0 lg:top-0.5"
              style={{
                opacity: pro ? 1 : 0,
                visibility: pro ? 'visible' : 'hidden',
                transform: pro ? 'none' : 'translateX(24px)',
                maxHeight: pro ? 200 : 0,
                transition: `opacity .6s, transform ${MOVE}, visibility .6s, max-height ${MOVE}`,
                transitionDelay: pro ? '.15s' : '0s',
              }}
            >
              <Stat term="Index" value={ticker?.markPrice ? formatScaled(ticker.markPrice, ticker.scale) : '--'} />
              <Stat term="Funding" value="--" title="Funding is not published by the engine yet" />
              <Stat term="Open interest" value={ticker?.openInterest ?? '--'} />
              <Stat term="24h volume" value={ticker ? `${ticker.volume24h} ${names.ticker}` : '--'} />
            </dl>
          </div>

          <div
            className="mt-7 mb-3"
            style={{ height: pro ? 490 : 340, marginRight: pro ? 56 : 8, transition: `height ${MOVE}, margin ${MOVE}` }}
          >
            {points.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-card border border-line text-muted">
                No trades in {names.name} yet.
              </div>
            ) : (
              <PriceChart
                label={`${names.name} price ${phrase}`}
                points={points}
                mode={pro ? 'candles' : 'line'}
                onHover={setHover}
                replayKey={range}
                className="h-full"
              />
            )}
          </div>

          <div className="-ml-3 flex">
            {CHART_RANGE_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={range === key}
                onClick={() => setRange(key)}
                className={`min-h-11 min-w-11 px-3 font-medium ${range === key ? 'text-text' : 'text-muted'}`}
              >
                {CHART_RANGES[key].label}
              </button>
            ))}
          </div>
        </section>

        <section
          aria-label="Order book"
          aria-hidden={!pro}
          className="overflow-hidden max-lg:order-3 max-lg:w-full"
          style={{
            width: pro ? 250 : 0,
            marginLeft: pro ? 36 : 0,
            opacity: pro ? 1 : 0,
            visibility: pro ? 'visible' : 'hidden',
            maxHeight: pro ? 760 : 0,
            transition: `width ${MOVE}, margin ${MOVE}, max-height ${MOVE}, opacity .4s ${pro ? '.2s' : '0s'}, visibility .5s`,
          }}
        >
          <div className="w-[250px] max-lg:w-full">
            {pro && (
              <OrderBookPanel book={orderBook} onPickPrice={(price) => setOrder((o) => pickBookPrice(o, price))} />
            )}
          </div>
        </section>

        <div
          className="min-w-0 max-w-full max-lg:!ml-0"
          style={{ flex: '1 1 300px', marginLeft: pro ? 36 : 72, transition: `margin ${MOVE}` }}
        >
          <OrderCard
            marketId={market.id}
            market={names}
            rules={rules}
            pro={pro}
            livePrice={livePrice}
            book={book}
            available={balance === null ? null : BigInt(balance)}
            state={order}
            onChange={setOrder}
            onPlaced={afterChange}
          />
        </div>
      </div>

      {isLoggedIn ? (
        <>
          <PositionsList positions={account.positions} pro={pro} markets={marketsById} onChanged={afterChange} />
          <p role="status" className="min-h-6 pt-3 text-muted">
            {note}
          </p>
          <OpenOrdersList orders={account.orders} pro={pro} ticker={names.ticker} onChanged={afterChange} />
        </>
      ) : (
        <p className="pt-14 text-muted">
          <a href="/login" className="underline underline-offset-4">
            Log in
          </a>{' '}
          to see your positions and orders.
        </p>
      )}
    </div>
  );
}

/** Best bid and ask in engine units, or null until the book has loaded. */
function bookTop(orderbook: ReturnType<typeof useOrderBook>['orderbook']): BookTop | null {
  if (!orderbook) return null;
  const best = (levels: number[]) => (levels[0] === undefined ? null : BigInt(Math.round(levels[0])));
  return { bestBid: best(orderbook.bidLevels), bestAsk: best(orderbook.askLevels) };
}

function Stat({ term, value, title }: { term: string; value: string; title?: string }) {
  return (
    <div title={title}>
      <dt className="text-sm text-muted">{term}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
