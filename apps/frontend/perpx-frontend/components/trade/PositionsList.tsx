'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { LiquidationBar } from '@/components/ui/LiquidationBar';
import { ENGINE_PRICE_SCALE, formatSignedUnits, formatUnits } from '@/lib/format';
import { closePosition, TradeRequestError, type OpenPosition } from '@/lib/trade/api';
import { viewPosition } from '@/lib/trade/orderPreview';
import { formatQuantity } from '@/lib/trade/quantity';

/** Distance below which a position counts as close to liquidation (amber). */
const NEAR_PCT = 3;

const usd = (value: bigint | string) => formatUnits(value, ENGINE_PRICE_SCALE, 2);

type PositionsListProps = {
  positions: OpenPosition[];
  pro: boolean;
  /** Name and current price (engine units) for each market id. */
  markets: Record<string, { name: string; ticker: string; price: bigint | null }>;
  onChanged: (message: string) => void;
};

/** Open positions: distance to liquidation and PnL; Pro adds size, entry, margin and liquidation price. */
export function PositionsList({ positions, pro, markets, onChanged }: PositionsListProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function close(position: OpenPosition, name: string) {
    setBusyId(position.id);
    try {
      await closePosition(position);
      setOpenId(null);
      onChanged(`Closed ${name}.`);
    } catch (failure) {
      onChanged(failure instanceof TradeRequestError ? failure.message : `Could not close ${name}. Try again.`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="pt-14">
      <h2 className="num-lg pb-2.5 text-2xl">Your positions</h2>
      {positions.length === 0 ? (
        <p className="text-muted">You have no open positions.</p>
      ) : (
        <ul>
          {positions.map((position) => {
            const market = markets[position.marketId] ?? { name: 'Market', ticker: '', price: null };
            const mark = market.price ?? BigInt(position.avgPrice);
            const view = viewPosition(position, mark);
            const near = view.distancePct < NEAR_PCT;
            const long = position.side === 'LONG';
            const open = openId === position.id;
            const label = `${long ? 'Long' : 'Short'} ${position.effectiveLeverage}x`;

            return (
              <li key={position.id} className="border-t border-line">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : position.id)}
                  aria-expanded={open}
                  className="flex min-h-20 w-full items-center gap-4 text-left"
                >
                  <span className="min-w-0 flex-1 text-lg font-medium">
                    {market.name}
                    <span className={`block text-sm font-normal ${long ? 'text-long' : 'text-short'}`}>{label}</span>
                  </span>
                  {pro && (
                    <>
                      <Stat value={`${formatQuantity(view.qty)} ${market.ticker}`} label="Size" />
                      <Stat value={usd(view.entry)} label="Entry" />
                      <Stat value={usd(position.initialMargin)} label="Margin" />
                      <Stat value={usd(view.liquidationPrice)} label="Liquidated at" amber />
                    </>
                  )}
                  <LiquidationBar
                    distancePct={view.distancePct}
                    nearPct={NEAR_PCT}
                    fullScalePct={16}
                    className="hidden flex-[1.3] sm:block"
                  />
                  <span
                    className={`min-w-0 flex-1 text-right text-lg font-medium ${view.pnl >= 0n ? 'text-long' : 'text-short'}`}
                  >
                    {formatSignedUnits(view.pnl, ENGINE_PRICE_SCALE, 2)}
                    <span className={`block text-sm font-normal ${near ? 'text-liquidation' : 'text-muted'}`}>
                      {view.distancePct.toFixed(1)}% away
                    </span>
                  </span>
                </button>

                <div
                  className="grid transition-all duration-500 ease-out-soft"
                  style={{
                    gridTemplateRows: open ? '1fr' : '0fr',
                    opacity: open ? 1 : 0,
                    visibility: open ? 'visible' : 'hidden',
                  }}
                >
                  <div className="overflow-hidden">
                    <div className="flex flex-wrap items-center gap-x-11 gap-y-4 px-1 pb-6 pt-1">
                      {!pro && (
                        <>
                          <Detail label="Size" value={`${formatQuantity(view.qty)} ${market.ticker}`} />
                          <Detail label="Entry" value={usd(view.entry)} />
                          <Detail label="Liquidated at" value={usd(view.liquidationPrice)} amber />
                          <Detail label="Margin" value={usd(position.initialMargin)} />
                        </>
                      )}
                      <Button
                        variant="secondary"
                        className="ml-auto"
                        disabled={busyId === position.id}
                        onClick={() => close(position, market.name)}
                      >
                        {busyId === position.id ? 'Closing…' : 'Close'}
                      </Button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Stat({ value, label, amber }: { value: string; label: string; amber?: boolean }) {
  return (
    <span className={`hidden min-w-0 flex-[0.9] font-medium lg:block ${amber ? 'text-liquidation' : ''}`}>
      {value}
      <span className="block text-sm font-normal text-muted">{label}</span>
    </span>
  );
}

function Detail({ label, value, amber }: { label: string; value: string; amber?: boolean }) {
  return (
    <div>
      <div className="text-sm text-muted">{label}</div>
      <span className={amber ? 'text-liquidation' : ''}>{value}</span>
    </div>
  );
}
