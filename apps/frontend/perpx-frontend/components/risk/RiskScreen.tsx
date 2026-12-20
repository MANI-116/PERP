'use client';

import { useContext, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { LiquidationBar } from '@/components/ui/LiquidationBar';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { useAccountOverview } from '@/hooks/useAccountOverview';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { useTickers } from '@/hooks/useTickers';
import { ENGINE_PRICE_SCALE, formatSignedUnits, formatUnits } from '@/lib/format';
import { simulateCrash, type CrashAccount, type CrashPosition } from '@/lib/risk/crash';
import { CRASH_TARGET_BPS, MOVE_STEP_BPS, playbackMove } from '@/lib/risk/playback';
import { SAMPLE_MARKETS, SAMPLE_SPECS, sampleAccount } from '@/lib/risk/samples';
import { crashSummary } from '@/lib/risk/summary';
import { marketName } from '@/lib/trade/marketNames';
import { distanceToLiquidationPct } from '@/lib/trade/orderPreview';
import { UserContext } from '@/providers/userState';

/** The slider runs from −20% to +20%. */
const MAX_MOVE_BPS = 2_000;
/** A position closer than this to liquidation turns amber (same as Trade). */
const NEAR_PCT = 3;
/** Start the crash half a second after the click, as in the design. */
const PLAY_DELAY_MS = 500;
const ALL = 'all';

type Row = { name: string; label: string };
type Source = { account: CrashAccount; rows: Record<string, Row>; sampleNote: string | null };

const usd = (value: bigint) => formatUnits(value, ENGINE_PRICE_SCALE, 2);

function moveText(bps: number): string {
  return `${bps > 0 ? '+' : ''}${(bps / 100).toFixed(1)}%`;
}

function sideLabel(side: 'LONG' | 'SHORT', leverage: string) {
  return `${side === 'LONG' ? 'Long' : 'Short'} ${leverage}x`;
}

function samples(note: string): Source {
  const rows: Record<string, Row> = {};
  const account = sampleAccount();
  account.positions.forEach((position, i) => {
    const spec = SAMPLE_SPECS[i]!;
    rows[position.id] = {
      name: SAMPLE_MARKETS[spec.marketId]?.name ?? spec.name,
      label: sideLabel(spec.side, spec.leverage.toString()),
    };
  });
  return { account, rows, sampleNote: note };
}

/**
 * What if the market crashed? Moves every price (or one market's) and shows which positions would be liquidated
 * and what the account would be worth. Works without an account or a backend, on clearly labelled sample positions.
 */
export function RiskScreen() {
  const { user } = useContext(UserContext);
  const overview = useAccountOverview(user.isLoggedIn);
  const tickers = useTickers();
  const reducedMotion = usePrefersReducedMotion();

  const [moveBps, setMoveBps] = useState(-800);
  const [scope, setScope] = useState<string>(ALL);
  const [playing, setPlaying] = useState(false);
  const frame = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const source: Source | null = useMemo(() => {
    if (!user.isLoggedIn) return samples('Sample positions. Log in to try it on your own.');
    if (overview.status === 'loading') return null;
    if (overview.status === 'error') {
      return samples('Your account cannot be reached right now, so these are sample positions.');
    }
    if (overview.positions.length === 0) return samples('You have no open positions, so these are samples.');

    const names = Object.fromEntries(overview.markets.map((m) => [m.id, marketName(m.symbol).name]));
    const rows: Record<string, Row> = {};
    const positions: CrashPosition[] = overview.positions.map((p) => {
      const last = tickers[p.marketId]?.lastPrice;
      rows[p.id] = { name: names[p.marketId] ?? 'Market', label: sideLabel(p.side, p.effectiveLeverage) };
      return {
        id: p.id,
        marketId: p.marketId,
        side: p.side,
        qty: BigInt(p.qty),
        entry: BigInt(p.avgPrice),
        initialMargin: BigInt(p.initialMargin),
        liquidationPrice: BigInt(p.liquidationPrice),
        // Same price as Trade uses; before the first trade the entry stands in.
        mark: last ? BigInt(last) : BigInt(p.avgPrice),
      };
    });
    return {
      account: { available: overview.available, locked: overview.locked, positions },
      rows,
      sampleNote: null,
    };
  }, [user.isLoggedIn, overview, tickers]);

  const marketsInPlay = useMemo(() => {
    if (!source) return [];
    const seen = new Map<string, string>();
    for (const p of source.account.positions) seen.set(p.marketId, source.rows[p.id]?.name ?? 'Market');
    return [...seen.entries()];
  }, [source]);
  const activeScope = marketsInPlay.some(([id]) => id === scope) ? scope : ALL;

  const result = useMemo(() => {
    if (!source) return null;
    const move = BigInt(moveBps);
    return simulateCrash(
      source.account,
      activeScope === ALL ? { all: move } : { all: 0n, byMarket: { [activeScope]: move } },
    );
  }, [source, moveBps, activeScope]);

  function stop() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    setPlaying(false);
  }

  function play() {
    if (playing) return stop();
    if (reducedMotion) return setMoveBps(CRASH_TARGET_BPS);
    setPlaying(true);
    setMoveBps(0);
    const start = performance.now() + PLAY_DELAY_MS;
    const step = (now: number) => {
      const elapsed = now - start;
      setMoveBps(playbackMove(elapsed));
      if (playbackMove(elapsed) === CRASH_TARGET_BPS) {
        frame.current = null;
        setPlaying(false);
        return;
      }
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  const scopeName = activeScope === ALL ? null : marketsInPlay.find(([id]) => id === activeScope)?.[1];
  const liquidatedNames = result && source ? result.liquidated.map((id) => source.rows[id]?.name ?? 'Market') : [];

  return (
    <div className="mx-auto w-full max-w-[880px] pb-16 pt-[clamp(20px,4vw,60px)]">
      <div className="text-center">
        <h1 className="text-xl font-medium text-muted">What if the market crashed?</h1>
        <div className="num-lg text-[clamp(72px,12vw,168px)] leading-[1.15]">
          <RollingNumber value={moveText(moveBps)} />
        </div>
        <label className="mx-auto mt-2.5 block max-w-[560px]">
          <span className="sr-only">{scopeName ? `Move the price of ${scopeName}` : 'Move all prices'}</span>
          <input
            type="range"
            min={-MAX_MOVE_BPS}
            max={MAX_MOVE_BPS}
            step={MOVE_STEP_BPS}
            value={moveBps}
            onChange={(e) => {
              stop();
              setMoveBps(Number(e.target.value));
            }}
            className="h-8 w-full accent-text"
          />
        </label>

        {marketsInPlay.length > 1 && (
          <label className="mt-3 inline-flex min-h-11 items-center gap-3 text-muted">
            Move
            <select
              value={activeScope}
              onChange={(e) => setScope(e.target.value)}
              className="min-h-11 rounded-full border border-control-line bg-surface px-4 text-text"
            >
              <option value={ALL}>all markets</option>
              {marketsInPlay.map(([id, name]) => (
                <option key={id} value={id}>
                  {name} only
                </option>
              ))}
            </select>
          </label>
        )}

        <div>
          <Button onClick={play} className="mt-5 min-h-12 min-w-[180px]" disabled={!result}>
            {playing ? 'Stop' : 'Play a crash'}
          </Button>
        </div>
      </div>

      {source === null || result === null ? (
        <p role="status" className="pt-14 text-center text-muted">
          Loading your positions…
        </p>
      ) : (
        <>
          {source.sampleNote && (
            <p className="pt-12 text-center text-muted">
              <span className="mr-2 rounded-full border border-control-line px-2.5 py-0.5 text-sm text-text">
                Sample
              </span>
              {source.sampleNote}
            </p>
          )}

          <ul className={source.sampleNote ? 'pt-6' : 'pt-14'} aria-label="Positions after the move">
            {result.outcomes.map((outcome) => {
              const row = source.rows[outcome.id] ?? { name: 'Market', label: '' };
              const position = source.account.positions.find((p) => p.id === outcome.id)!;
              const distance = distanceToLiquidationPct(outcome.side, outcome.price, position.liquidationPrice);
              const long = outcome.side === 'LONG';
              return (
                <li
                  key={outcome.id}
                  className="grid min-h-20 grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(94px,1fr)] items-center gap-3.5 border-t border-line"
                >
                  <div>
                    <div className="text-lg font-medium">{row.name}</div>
                    <div className={`text-sm ${long ? 'text-long' : 'text-short'}`}>{row.label}</div>
                  </div>
                  <LiquidationBar distancePct={distance} nearPct={NEAR_PCT} fullScalePct={30} />
                  <div className="text-right">
                    {outcome.liquidated ? (
                      <span className="text-lg font-medium text-liquidation">Liquidated</span>
                    ) : (
                      <>
                        <span className={`text-lg font-medium ${outcome.pnl >= 0n ? 'text-long' : 'text-short'}`}>
                          {formatSignedUnits(outcome.pnl, ENGINE_PRICE_SCALE, 2)}
                        </span>
                        <span className={`block text-sm ${distance < NEAR_PCT ? 'text-liquidation' : 'text-muted'}`}>
                          {distance.toFixed(1)}% from liquidation
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <p
            role="status"
            className="num-lg mx-auto min-h-[4.1em] max-w-[26em] pt-11 text-center text-[clamp(20px,2.2vw,28px)] leading-[1.35] tracking-[-0.015em] [text-wrap:balance]"
          >
            {crashSummary({
              positions: result.outcomes.length,
              liquidated: liquidatedNames,
              shortfall: result.shortfall,
            })}
          </p>
          <p className="pt-2 text-center text-muted">
            {source.sampleNote ? 'This sample account' : 'Your account'} would go from {usd(result.valueBefore)} to{' '}
            {usd(result.valueAfter)} USDC ({formatSignedUnits(result.change, ENGINE_PRICE_SCALE, 2)}), before fees, if
            each close fills at the moved price.
          </p>
          <p className="pt-5 text-center text-muted">
            Insurance fund: not available yet. The exchange does not run or publish one.
          </p>
        </>
      )}
    </div>
  );
}
