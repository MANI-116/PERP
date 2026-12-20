'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { Logo } from '@/components/shell/Logo';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { API_BASE, WS_URL } from '@/lib/config';
import { ENGINE_PRICE_SCALE, formatUnits } from '@/lib/format';
import { marketName } from '@/lib/trade/marketNames';
import { healthUrls, nudgeServices } from '@/lib/waking/probes';
import type { BackendMarket, Candle, Ticker } from '@/types';
import { leverageDemo, leverageRange } from './leverageDemo';

const PREFERRED_SYMBOL = 'BTCUSDT';
/** While the backend wakes, look for the price again this often; stop once it is there. */
const RETRY_MS = 5_000;
const CHART_H = 340;

type LiveMarket = { market: BackendMarket; price: bigint; closes: number[] };

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as T;
}

async function loadLiveMarket(): Promise<LiveMarket | null> {
  const { markets = [] } = await getJson<{ markets?: BackendMarket[] }>('/markets');
  const market = markets.find((m) => m.symbol === PREFERRED_SYMBOL) ?? markets[0];
  if (!market) return null;
  const [{ ticker }, candles] = await Promise.all([
    getJson<{ ticker?: Ticker }>(`/ticker/${market.id}`),
    getJson<{ data?: Candle[] }>(`/candles/${market.id}?interval=1h&limit=72`).catch(() => ({ data: [] })),
  ]);
  if (!ticker?.lastPrice) return null;
  const closes = (candles.data ?? []).map((c) => Number(c.close) / ENGINE_PRICE_SCALE).filter(Number.isFinite);
  return { market, price: BigInt(ticker.lastPrice), closes };
}

/** The real price for the slider. Renders without it: the page never waits for the backend. */
function useLiveMarket(): LiveMarket | null {
  const [live, setLive] = useState<LiveMarket | null>(null);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async () => {
      const found = await loadLiveMarket().catch(() => null);
      if (stopped) return;
      if (found) setLive(found);
      else timer = setTimeout(attempt, RETRY_MS);
    };
    void attempt();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  return live;
}

function linePath(values: number[], lo: number, hi: number): string {
  const n = values.length - 1;
  return values
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${((i / n) * 1000).toFixed(1)} ${(((hi - v) / (hi - lo)) * CHART_H).toFixed(1)}`)
    .join('');
}

const primaryLink =
  'inline-flex min-h-12 items-center justify-center rounded-full border-0 bg-text px-6 text-base font-medium text-bg transition-transform active:scale-[0.98]';

/** The landing page, from design/perpx-design/desktop/Main.dc.html. */
export function Landing({ isLoggedIn }: { isLoggedIn: boolean }) {
  // Start waking the sleeping services while the visitor reads. Nobody waits for these answers.
  useEffect(() => {
    nudgeServices(healthUrls(API_BASE, WS_URL));
  }, []);

  const live = useLiveMarket();
  const mmr = live ? BigInt(live.market.mmr) : null;
  const range = mmr !== null ? leverageRange(mmr) : { min: 2, max: 10 };
  const [leverage, setLeverage] = useState(8);
  const lev = Math.min(Math.max(leverage, range.min), range.max);
  const demo = live && mmr !== null ? leverageDemo({ entry: live.price, leverage: lev, mmr }) : null;
  const name = live ? marketName(live.market.symbol).name : 'Bitcoin';

  const chart = useMemo(() => {
    if (!live || !demo) return null;
    const price = Number(live.price) / ENGINE_PRICE_SCALE;
    const values = live.closes.length >= 2 ? live.closes : [price, price];
    const liq = Number(demo.liquidationPrice) / ENGINE_PRICE_SCALE;
    const top = Math.max(...values, price);
    // Room for the liquidation line at the highest leverage the slider allows.
    const lowestLiq = mmr !== null ? Number(leverageDemo({ entry: live.price, leverage: range.max, mmr }).liquidationPrice) : 0;
    const bottom = Math.min(...values, liq, lowestLiq / ENGINE_PRICE_SCALE);
    const pad = (top - bottom) * 0.15 || top * 0.05;
    const lo = bottom - pad;
    const hi = top + pad;
    const line = linePath(values, lo, hi);
    return { line, area: `${line}L1000 ${CHART_H}L0 ${CHART_H}z`, liqTop: `${((hi - liq) / (hi - lo)) * 100}%` };
  }, [live, demo, mmr, range.max]);

  const liqText = demo ? formatUnits(demo.liquidationPrice, ENGINE_PRICE_SCALE, 1) : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="page-wrapper flex items-center justify-between py-[18px]">
        <Logo />
        <Link href={isLoggedIn ? '/trade' : '/login'} className="flex min-h-11 items-center font-medium hover:text-accent">
          {isLoggedIn ? 'Trade' : 'Log in'}
        </Link>
      </header>

      <main>
        <section className="px-5 pt-[clamp(36px,6vw,84px)] text-center">
          <h1 className="num-lg mx-auto max-w-[12em] text-[clamp(38px,5.2vw,74px)] leading-[1.04] text-balance">
            Know your exit before you enter
          </h1>
          <p className="mx-auto max-w-[44ch] pt-5 pb-[30px] text-lg text-muted">
            PerpX shows the exact price where you would be liquidated, before you place the trade.
          </p>
          <Link href={isLoggedIn ? '/trade' : '/start'} className={primaryLink}>
            {isLoggedIn ? 'Go to Trade' : 'Open a test account'}
          </Link>
          <p className="pt-3.5 text-sm text-muted">Test money, no sign-up</p>
        </section>

        <section aria-label="Try the leverage slider" className="pt-14">
          <div className="relative h-[340px] overflow-hidden">
            {chart ? (
              <>
                <svg
                  role="img"
                  aria-label={`${name} price, last 3 days`}
                  viewBox={`0 0 1000 ${CHART_H}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 h-full w-full overflow-visible"
                  style={{ animation: 'draw-in var(--dur-chart) var(--ease)' }}
                >
                  <path d={chart.area} fill="var(--color-text)" opacity=".05" />
                  <path
                    d={chart.line}
                    fill="none"
                    stroke="var(--color-text)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <div
                  className="absolute inset-x-0 h-[400px] border-t-[1.5px] border-liquidation bg-liquidation/[0.08]"
                  style={{ top: chart.liqTop, transition: 'top var(--dur-fade) var(--ease)' }}
                />
                <div
                  className="absolute right-[clamp(20px,4vw,56px)] pt-3 text-right text-liquidation"
                  style={{ top: chart.liqTop, transition: 'top var(--dur-fade) var(--ease)' }}
                >
                  <div className="text-sm">Liquidated at</div>
                  <div className="num-lg text-[30px]">{liqText && <RollingNumber value={liqText} />}</div>
                </div>
              </>
            ) : (
              <p role="status" className="flex h-full items-center justify-center text-muted">
                Waiting for the live {name} price…
              </p>
            )}
          </div>

          <div className="mx-auto max-w-[520px] px-5 pt-[34px] text-center">
            <label>
              <span className="flex justify-between">
                <span className="text-muted">Leverage</span>
                <span className="font-medium">{lev}x</span>
              </span>
              <input
                type="range"
                min={range.min}
                max={range.max}
                value={lev}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="h-8 w-full accent-text"
              />
            </label>
            <p className="pt-2 text-lg">
              {demo ? `A ${demo.dropPct.toFixed(1)}% drop ends this ${lev}x long on ${name}.` : 'The drop that ends the trade shows here.'}
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1040px] px-5 py-[clamp(72px,9vw,128px)]">
          <h2 className="num-lg pb-10 text-[clamp(26px,2.8vw,38px)] leading-[1.15]">When a trade fails, losses stop here</h2>
          <ul className="flex flex-wrap gap-8">
            {[
              { title: 'Your margin', text: 'Only what you put into that one trade.', colour: 'bg-long', delay: '0.4s' },
              {
                title: 'The insurance fund',
                text: 'The exchange balance covers the gap if price jumps past your margin.',
                // Not amber: amber is only for liquidation prices (rule U3).
                colour: 'bg-muted',
                delay: '1.3s',
              },
              {
                title: 'Other traders',
                text: 'A last resort if the fund runs out. Not built on PerpX yet.',
                colour: 'bg-short',
                delay: '2.2s',
              },
            ].map((item) => (
              <li key={item.title} className="flex-[1_1_240px] list-none">
                <div className="h-1 overflow-hidden rounded-sm bg-line">
                  <div
                    className={`h-full origin-left ${item.colour}`}
                    style={{ animation: `landing-fill 1.1s var(--ease) ${item.delay} backwards` }}
                  />
                </div>
                <h3 className="pt-[18px] text-lg font-medium">{item.title}</h3>
                <p className="max-w-[32ch] pt-1 text-muted">{item.text}</p>
              </li>
            ))}
          </ul>
          <style>{'@keyframes landing-fill{from{transform:scaleX(0)}}'}</style>
        </section>
      </main>

      <footer className="page-wrapper mt-auto flex flex-wrap items-center justify-between gap-x-8 py-[18px] text-sm text-muted">
        <span>A portfolio project by Mani Vathala</span>
        <a href="https://www.manivathala.com/" className="flex min-h-11 items-center hover:text-accent">
          manivathala.com
        </a>
      </footer>
    </div>
  );
}
