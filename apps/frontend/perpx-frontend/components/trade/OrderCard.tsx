'use client';

import { useEffect, useState } from 'react';
import { PRICE_SCALE } from '@repo/domain';

import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { LiquidationBar } from '@/components/ui/LiquidationBar';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { SegmentedToggle } from '@/components/ui/SegmentedToggle';
import { ENGINE_PRICE_SCALE, formatUnits } from '@/lib/format';
import { placeOrder, TradeRequestError } from '@/lib/trade/api';
import type { BookTop, OrderType } from '@/lib/trade/limitOrder';
import { blockedReason, buttonLabel, helpLine, worthLine, type MarketNames } from '@/lib/trade/orderCopy';
import { chooseSide, chooseType, chooseUnit, typeLimitPrice, type OrderFormState } from '@/lib/trade/orderForm';
import { parseUsd, previewOrder, type MarketRules, type OrderPreview } from '@/lib/trade/orderPreview';
import { formatQuantity, quantityFromText, quantityStep, type QuantityUnit } from '@/lib/trade/quantity';

const SIDES = [
  { value: 'LONG', label: 'Long', thumbClassName: 'bg-long-fill', selectedTextClassName: 'text-white' },
  { value: 'SHORT', label: 'Short', thumbClassName: 'bg-short-fill', selectedTextClassName: 'text-white' },
] as const;

const TYPES = [
  { value: 'MARKET', label: 'Market' },
  { value: 'LIMIT', label: 'Limit' },
] as const;

const usd = (value: bigint, decimals = 2) => formatUnits(value, ENGINE_PRICE_SCALE, decimals);

type OrderCardProps = {
  marketId: string;
  market: MarketNames;
  rules: MarketRules;
  pro: boolean;
  /** Current price in engine units, or null while it loads. */
  livePrice: bigint | null;
  /** Best bid and ask, or null until the order book has loaded. */
  book: BookTop | null;
  available: bigint | null;
  state: OrderFormState;
  onChange: (update: (state: OrderFormState) => OrderFormState) => void;
  onPlaced: (message: string) => void;
};

function placedMessage(preview: OrderPreview, type: OrderType, market: MarketNames): string {
  const what = `${formatQuantity(preview.qty)} ${market.ticker}`;
  if (type === 'MARKET') return `Market order sent for ${what}. What filled is in your positions.`;
  const at = usd(preview.price, 0);
  if (preview.marketable) return `Limit order for ${what} at ${at} filled now. Any part left waits in Open orders.`;
  return `Limit order for ${what} placed at ${at}. It waits in Open orders.`;
}

function liquidationNote(preview: OrderPreview, long: boolean, type: OrderType, market: MarketNames): string {
  if (preview.distancePct === null) return 'Enter a quantity to see where this trade would end.';
  const pct = preview.distancePct.toFixed(1);
  if (type === 'LIMIT' && !preview.marketable) return `${pct}% ${long ? 'below' : 'above'} your limit price`;
  return `If ${market.name} ${long ? 'falls' : 'rises'} ${pct}%`;
}

/**
 * Place a trade: side, Market or Limit, quantity, leverage, what you pay and the liquidation price before you
 * commit. Pro opens the order value, fee and available rows. Values stay when the view, side or type changes.
 */
export function OrderCard({
  marketId,
  market,
  rules,
  pro,
  livePrice,
  book,
  available,
  state,
  onChange,
  onPlaced,
}: OrderCardProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justPlaced, setJustPlaced] = useState(false);

  useEffect(() => {
    if (!justPlaced) return;
    const timer = setTimeout(() => setJustPlaced(false), 2200);
    return () => clearTimeout(timer);
  }, [justPlaced]);

  const long = state.side === 'LONG';
  const isLimit = state.type === 'LIMIT';
  const step = quantityStep();
  const limitPrice = parseUsd(state.limitText);
  const usableLimit = limitPrice !== null && limitPrice > 0n ? limitPrice : null;
  // The quantity is valued at the limit price for a limit order, else at the live price.
  const valuePrice = isLimit ? usableLimit : livePrice;
  const qty = quantityFromText({ text: state.qtyText, unit: state.unit, price: valuePrice, step });

  const preview = previewOrder({
    ...rules,
    side: state.side,
    type: state.type,
    qty,
    leverage: BigInt(state.leverage),
    livePrice,
    limitPrice: isLimit ? limitPrice : null,
    book,
    available: available ?? 0n,
  });
  const blocked = blockedReason(preview.problem, state.side, market);
  const maxLeverage = Number(preview.maxLeverage);
  const liquidation = preview.liquidationPrice;
  const disabled = !justPlaced && (blocked !== null || submitting || available === null);

  async function submit() {
    if (disabled || justPlaced) return;
    setSubmitting(true);
    setError(null);
    try {
      await placeOrder({
        marketId,
        side: state.side,
        type: state.type,
        leverage: BigInt(state.leverage),
        qty: preview.qty,
        priceUsd: isLimit ? preview.price / PRICE_SCALE : 0n,
      });
      setJustPlaced(true);
      onPlaced(placedMessage(preview, state.type, market));
    } catch (failure) {
      setError(failure instanceof TradeRequestError ? failure.message : 'Could not place the order. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const buttonText = justPlaced
    ? 'Order placed'
    : (blocked ??
      buttonLabel({ side: state.side, type: state.type, qty: preview.qty, limitPrice: usableLimit, market }));

  const units: { value: QuantityUnit; label: string }[] = [
    { value: 'COIN', label: market.ticker },
    { value: 'USDC', label: 'USDC' },
  ];

  return (
    <section aria-label="Place a trade" className="min-w-0 self-start rounded-card bg-surface p-6">
      <div className="flex flex-col gap-5">
        <SegmentedToggle
          label="Side"
          options={SIDES}
          value={state.side}
          onChange={(side) => onChange((s) => chooseSide(s, side, livePrice))}
        />

        <div>
          <SegmentedToggle
            label="Order type"
            options={TYPES}
            value={state.type}
            onChange={(type) => onChange((s) => chooseType(s, type, livePrice))}
            className="bg-bg"
          />
          <p aria-live="polite" className="min-h-[3em] pt-3 text-sm text-muted">
            {helpLine({
              side: state.side,
              type: state.type,
              market,
              livePrice,
              limitPrice: usableLimit,
              marketable: preview.marketable,
            })}
          </p>
        </div>

        <div
          className="-mt-5 grid transition-all duration-700 ease-out-soft"
          style={{
            gridTemplateRows: isLimit ? '1fr' : '0fr',
            opacity: isLimit ? 1 : 0,
            visibility: isLimit ? 'visible' : 'hidden',
          }}
        >
          <div className="overflow-hidden">
            <label className="block pt-2 pb-1">
              <span className="text-muted">Limit price</span>
              <span className="flex items-baseline gap-2.5 border-b border-control-line">
                <input
                  inputMode="numeric"
                  value={state.limitText}
                  onChange={(e) => onChange((s) => typeLimitPrice(s, e.target.value))}
                  className="min-w-0 flex-1 bg-transparent py-1 text-2xl font-medium outline-none"
                />
                <span className="text-muted">USDC</span>
              </span>
            </label>
          </div>
        </div>

        <div>
          <label htmlFor="order-quantity" className="text-muted">
            Quantity
          </label>
          <div className="flex items-center border-b border-control-line">
            <input
              id="order-quantity"
              inputMode="decimal"
              placeholder="0"
              value={state.qtyText}
              onChange={(e) => onChange((s) => ({ ...s, qtyText: e.target.value }))}
              className="num-lg min-w-0 flex-1 bg-transparent py-1 text-[30px] outline-none placeholder:text-muted"
            />
            <div role="group" aria-label="Quantity unit" className="flex">
              {units.map((unit) => (
                <button
                  key={unit.value}
                  type="button"
                  aria-pressed={state.unit === unit.value}
                  onClick={() => onChange((s) => chooseUnit(s, unit.value, valuePrice, step))}
                  className={`min-h-11 min-w-11 px-1 text-sm font-medium transition-colors duration-300 ${
                    state.unit === unit.value ? 'text-text' : 'text-muted'
                  }`}
                >
                  {unit.label}
                </button>
              ))}
            </div>
          </div>
          <p className="pt-2 text-sm text-muted">{worthLine({ unit: state.unit, qty, price: valuePrice, market })}</p>
        </div>

        <label className="block">
          <span className="flex justify-between">
            <span className="text-muted">Leverage</span>
            <span className="font-medium">{state.leverage}x</span>
          </span>
          <input
            type="range"
            min={1}
            max={maxLeverage}
            value={Math.min(state.leverage, maxLeverage)}
            onChange={(e) => onChange((s) => ({ ...s, leverage: Number(e.target.value) }))}
            className="h-8 w-full accent-text"
          />
        </label>

        <div>
          <div className="flex items-baseline justify-between">
            <span className="text-muted">You pay</span>
            <span className="text-[22px] font-medium">
              {liquidation === null ? '--' : <RollingNumber value={`${usd(preview.margin)} USDC`} />}
            </span>
          </div>
          <p className="text-sm text-muted">Your margin, at {state.leverage}x leverage</p>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="text-muted">Liquidated at</span>
            <span className="text-[22px] font-medium text-liquidation">
              {liquidation === null ? '--' : <RollingNumber value={usd(liquidation)} />}
            </span>
          </div>
          <LiquidationBar distancePct={preview.distancePct ?? 0} fullScalePct={50} className="mt-1.5" />
          <p className="text-sm text-muted">{liquidationNote(preview, long, state.type, market)}</p>
        </div>

        <Button
          variant={justPlaced ? 'primary' : long ? 'long' : 'short'}
          disabled={disabled}
          onClick={submit}
          className="min-h-[54px] w-full text-base"
        >
          {submitting ? 'Placing…' : buttonText}
        </Button>
        {error && (
          <p role="alert" className="-mt-2 text-sm text-short">
            {error}
          </p>
        )}

        <Disclosure labels={{ closed: 'Fees and size', open: 'Hide details' }} open={pro ? true : undefined}>
          <dl className="pt-1.5 text-sm">
            <Row term="Order value" value={`${usd(preview.notional)} USDC`} />
            <Row
              term={preview.feeKind === 'maker' ? 'Opening fee (maker, while it waits)' : 'Opening fee (taker)'}
              value={`${usd(preview.fee, 4)} USDC`}
            />
            <Row term="Available" value={available === null ? '--' : `${usd(available)} USDC`} />
          </dl>
        </Disclosure>
      </div>
    </section>
  );
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <dt className="text-muted">{term}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
