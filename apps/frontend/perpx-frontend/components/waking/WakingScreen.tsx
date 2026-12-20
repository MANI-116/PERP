'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { Logo } from '@/components/shell/Logo';
import { Button } from '@/components/ui/Button';
import {
  SERVICES,
  WAKING_MESSAGES,
  awakeCount,
  messageIndex,
  phaseOf,
  progressOf,
  serviceStatus,
  wakingCopy,
  type ServiceId,
  type WakingState,
} from '@/lib/waking/state';
import { CANDLE_CSS, Candle } from './Candle';

/** One eye stays open this long after a sleeping candle is clicked. */
const POKE_MS = 1_100;
/** The ready hop starts once the last candle's own wake-up hop is over. */
const HOP_AFTER_READY_MS = 1_000;

const STATUS_COLOUR: Record<string, string> = {
  Awake: 'text-long',
  'Not answering': 'text-short',
};

const quietLink =
  'flex min-h-11 items-center font-medium text-muted underline decoration-control-line underline-offset-[5px] hover:text-text';

export type WakingScreenProps = {
  state: WakingState;
  now: number;
  /** The line under "Ready when you are". */
  readyText: string;
  onStart: () => void;
  onRetry: () => void;
};

/** The three candles, from design/perpx-design/desktop/Waking.dc.html. Presentational: state comes in. */
export function WakingScreen({ state, now, readyText, onStart, onRetry }: WakingScreenProps) {
  const [poked, setPoked] = useState<ServiceId | null>(null);
  const pokeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pokeTimer.current), []);

  const phase = phaseOf(state, now);
  const ready = phase === 'ready';
  const hopping = ready && state.readyAt !== null && now - state.readyAt >= HOP_AFTER_READY_MS;
  const copy = wakingCopy(state, now, readyText);
  const index = messageIndex(state, now);

  function poke(service: ServiceId) {
    if (state.awake[service]) return;
    setPoked(service);
    clearTimeout(pokeTimer.current);
    pokeTimer.current = setTimeout(() => setPoked(null), POKE_MS);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <style>{CANDLE_CSS}</style>
      <header className="page-wrapper py-[18px]">
        <Logo />
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-5 pt-2.5 pb-[72px] text-center">
        <div className="w-full max-w-[440px]">
          <div className="grid grid-cols-3 items-end justify-items-center">
            {SERVICES.map((service, i) => (
              <Candle
                key={service.id}
                index={i as 0 | 1 | 2}
                label={service.label}
                awake={state.awake[service.id]}
                poked={poked === service.id}
                hopping={hopping}
                onPoke={() => poke(service.id)}
              />
            ))}
          </div>

          <div
            role="progressbar"
            aria-label="Services awake"
            aria-valuemin={0}
            aria-valuemax={SERVICES.length}
            aria-valuenow={awakeCount(state)}
            className="h-0.5 rounded-[1px] bg-line"
          >
            <div
              className="h-full origin-left rounded-[1px] bg-long"
              style={{ transform: `scaleX(${progressOf(state, now)})`, transition: 'transform .5s linear' }}
            />
          </div>

          <div className="grid grid-cols-3 pt-3.5">
            {SERVICES.map((service) => {
              const status = serviceStatus(state, service.id, now, { poked: poked === service.id });
              return (
                <div key={service.id} className="text-center">
                  <div className="font-medium">{service.label}</div>
                  <div className={`text-sm ${STATUS_COLOUR[status] ?? 'text-muted'}`}>{status}</div>
                </div>
              );
            })}
          </div>
        </div>

        <h1 role="status" className="num-lg pt-11 text-[clamp(32px,3.4vw,46px)] leading-[1.12]">
          {copy.heading}
        </h1>
        <p className="max-w-[44ch] pt-3 text-[17px] text-balance text-muted">{copy.sub}</p>

        <div className="flex min-h-[132px] flex-col items-center gap-2.5 pt-[30px]">
          {(phase === 'waking' || phase === 'slow') && (
            <>
              <p key={index} className={`min-h-[3em] max-w-[46ch] text-balance ${index % 2 ? 'wk-in' : 'wk-in2'}`}>
                {WAKING_MESSAGES[index]}
              </p>
              <Link href="/risk" className={quietLink}>
                Crash the market while you wait
              </Link>
            </>
          )}
          {ready && (
            <Button className="wk-in min-h-[54px] min-w-[220px] text-base" onClick={onStart}>
              Start trading
            </Button>
          )}
          {phase === 'not-answering' && (
            <>
              <Button className="wk-in min-h-[54px] min-w-[220px] text-base" onClick={onRetry}>
                Try again
              </Button>
              <Link href="/risk" className={quietLink}>
                Use the crash simulator instead
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
