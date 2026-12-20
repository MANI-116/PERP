'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { useTickers } from '@/hooks/useTickers';
import { API_BASE } from '@/lib/config';
import { ENGINE_PRICE_SCALE, formatSignedPercent, formatUnits } from '@/lib/format';
import { filterMarkets, sparklinePath, thinPoints } from '@/lib/markets/markets';
import { marketName } from '@/lib/trade/marketNames';
import type { BackendMarket, Candle, Ticker } from '@/types';

/**
 * Quantities from the API are moving to base units, 1 coin = 1e8.
 * TODO: import QTY_SCALE from @repo/domain once it lands there. Nothing on this screen shows a size yet.
 */
export const QTY_SCALE = 100_000_000n;

/** 24 hours of 15-minute candles, thinned for the row sparkline. */
const SPARK_QUERY = 'interval=15m&limit=96';
const SPARK_POINTS = 32;

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; markets: BackendMarket[] };

async function fetchMarkets(signal: AbortSignal): Promise<BackendMarket[]> {
  const res = await fetch(`${API_BASE}/markets`, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`markets: ${res.status}`);
  const data = (await res.json()) as { markets?: BackendMarket[] };
  return data.markets ?? [];
}

function useMarkets() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchMarkets(controller.signal).then(
      (markets) => setLoad({ status: 'ready', markets }),
      (error) => {
        if (controller.signal.aborted) return;
        console.error('markets:', error);
        setLoad({ status: 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt]);
  const retry = useCallback(() => {
    setLoad({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  return { load, retry };
}

/** Closing prices over the last day, per market id. Missing until loaded; empty for a market with no trades. */
function useSparklines(markets: BackendMarket[]): Record<string, number[]> {
  const [lines, setLines] = useState<Record<string, number[]>>({});
  useEffect(() => {
    const controller = new AbortController();
    for (const market of markets) {
      fetch(`${API_BASE}/candles/${market.id}?${SPARK_QUERY}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<{ data?: Candle[] }>) : { data: [] }))
        .then(({ data = [] }) => {
          const closes = data.map((c) => Number(c.close) / ENGINE_PRICE_SCALE).filter(Number.isFinite);
          setLines((current) => ({ ...current, [market.id]: thinPoints(closes, SPARK_POINTS) }));
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [markets]);
  return lines;
}

/** Small prices need more places: 0.3214, not 0.32. */
function priceText(lastPrice: string): string {
  const decimals = BigInt(lastPrice) < 10n * BigInt(ENGINE_PRICE_SCALE) ? 4 : 2;
  return formatUnits(lastPrice, ENGINE_PRICE_SCALE, decimals);
}

function changeOf(ticker: Ticker | undefined): { text: string; colour: string } {
  if (!ticker) return { text: '--', colour: 'text-muted' };
  // No candle in the last 24 hours means no trades, so there is no change to show.
  if (ticker.open24h === null) return { text: 'No trades today', colour: 'text-muted' };
  const pct = ticker.change24h;
  return { text: formatSignedPercent(pct), colour: pct > 0 ? 'text-long' : pct < 0 ? 'text-short' : 'text-muted' };
}

const SPARK_COLOUR: Record<string, string> = {
  'text-long': 'var(--color-long)',
  'text-short': 'var(--color-short)',
  'text-muted': 'var(--color-muted)',
};

/** Markets, from design/perpx-design/desktop/Markets.dc.html, on the real market list and 24h tickers. */
export function MarketsScreen() {
  const { load, retry } = useMarkets();
  const tickers = useTickers();
  const markets = useMemo(() => (load.status === 'ready' ? load.markets : []), [load]);
  const sparklines = useSparklines(markets);
  const [query, setQuery] = useState('');

  const rows = useMemo(
    () => markets.map((market) => ({ market, ...marketName(market.symbol) })),
    [markets],
  );
  const shown = filterMarkets(rows, query);
  const suggestions = rows.slice(0, 3).map((r) => r.ticker);

  return (
    <div className="mx-auto w-full max-w-[960px] pt-[clamp(20px,4vw,56px)] pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <h1 className="num-lg text-[40px] leading-[1.1]">Markets</h1>
        <input
          aria-label="Find a market"
          placeholder="Find a market"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-[46px] flex-[0_1_240px] rounded-full border border-control-line bg-surface px-4 text-base"
        />
      </div>

      {load.status === 'loading' && (
        <p role="status" className="py-6 text-muted">
          Loading markets…
        </p>
      )}

      {load.status === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-4 py-6">
          <p>The market list did not load.</p>
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        </div>
      )}

      {load.status === 'ready' && rows.length === 0 && <p className="py-6">No markets are listed yet.</p>}

      {load.status === 'ready' && rows.length > 0 && shown.length === 0 && (
        <p className="py-6">
          No market matches that name.{suggestions.length > 0 && ` Try ${suggestions.join(', ')}.`}
        </p>
      )}

      <ul>
        {shown.map(({ market, name, ticker: short }, i) => {
          const ticker = tickers[market.id];
          const change = changeOf(ticker);
          const line = sparklines[market.id];
          const path = line ? sparklinePath(line, 1000, 100) : '';
          return (
            <li key={market.id}>
              <Link
                href={`/trade/${market.symbol}`}
                className="-mx-4 grid min-h-[76px] grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)] items-center gap-5 rounded-2xl px-4 hover:bg-surface"
              >
                <span className="text-lg font-medium">
                  {short}
                  <span className="block text-sm font-normal text-muted">{name}</span>
                </span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 1000 100"
                  preserveAspectRatio="none"
                  className="h-[34px] w-full overflow-visible"
                  style={{ animation: `draw-in 1.2s var(--ease) ${i * 0.06}s backwards` }}
                >
                  {path && (
                    <path
                      d={path}
                      fill="none"
                      stroke={SPARK_COLOUR[change.colour]}
                      strokeWidth="1.8"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
                <span className="text-right text-lg font-medium">
                  {ticker?.lastPrice ? priceText(ticker.lastPrice) : '--'}
                  <span className={`block text-sm font-normal ${change.colour}`}>{change.text}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
