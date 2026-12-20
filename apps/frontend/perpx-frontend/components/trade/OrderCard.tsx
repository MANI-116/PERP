"use client";

import { useEffect, useState } from "react";
import { PRICE_SCALE, type Side } from "@repo/domain";

import { Button } from "@/components/ui/Button";
import { Disclosure } from "@/components/ui/Disclosure";
import { LiquidationBar } from "@/components/ui/LiquidationBar";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { SegmentedToggle } from "@/components/ui/SegmentedToggle";
import { ENGINE_PRICE_SCALE, formatUnits } from "@/lib/format";
import { placeOrder, TradeRequestError } from "@/lib/trade/api";
import { parseUsd, previewOrder, type MarketRules, type OrderPreview } from "@/lib/trade/orderPreview";

const SIDES = [
  { value: "LONG", label: "Long", thumbClassName: "bg-long-fill", selectedTextClassName: "text-white" },
  { value: "SHORT", label: "Short", thumbClassName: "bg-short-fill", selectedTextClassName: "text-white" },
] as const;

const usd = (value: bigint, decimals = 2) => formatUnits(value, ENGINE_PRICE_SCALE, decimals);

export type OrderCardState = {
  side: Side;
  amountText: string;
  limitText: string;
  leverage: number;
};

type OrderCardProps = {
  marketId: string;
  marketName: string;
  rules: MarketRules;
  pro: boolean;
  /** Current price in engine units, or null while it loads. */
  livePrice: bigint | null;
  available: bigint | null;
  state: OrderCardState;
  onChange: (next: Partial<OrderCardState>) => void;
  onPlaced: (message: string) => void;
};

/** Why the button cannot be pressed, in the words the design uses. */
function blockedReason(preview: OrderPreview, wholeDollarLimit: boolean): string | null {
  if (!wholeDollarLimit) return "Use a whole-dollar limit price";
  const problem = preview.problem;
  if (!problem) return null;
  switch (problem.kind) {
    case "no-amount":
      return "Enter an amount";
    case "no-price":
      return "Waiting for a price";
    case "leverage":
      return `Leverage goes up to ${problem.max}x here`;
    case "below-minimum":
      return `Put in at least ${usd(problem.minAmount)} USDC`;
    case "insufficient":
      return "Not enough USDC";
  }
}

/**
 * Place a trade: side, amount, leverage and the liquidation price before you commit.
 * Pro adds the limit price and the size, fee and available rows. Values stay when the view changes.
 */
export function OrderCard({
  marketId,
  marketName,
  rules,
  pro,
  livePrice,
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

  const long = state.side === "LONG";
  const amount = parseUsd(state.amountText) ?? 0n;
  const limit = pro ? parseUsd(state.limitText) ?? 0n : 0n;
  const isLimit = limit > 0n;
  const wholeDollarLimit = !isLimit || limit % PRICE_SCALE === 0n;
  // A limit order only pays the maker fee if it rests: below the price for a long, above it for a short.
  const rests = isLimit && livePrice !== null && (long ? limit < livePrice : limit > livePrice);
  const entry = isLimit ? limit : livePrice ?? 0n;

  const preview = previewOrder({
    ...rules,
    side: state.side,
    amount,
    leverage: BigInt(state.leverage),
    price: entry,
    available: available ?? 0n,
    isLimit: rests,
  });
  const blocked = blockedReason(preview, wholeDollarLimit);
  const maxLeverage = Number(preview.maxLeverage);
  const liquidation = preview.liquidationPrice;

  async function submit() {
    if (blocked || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await placeOrder({
        marketId,
        side: state.side,
        type: isLimit ? "LIMIT" : "MARKET",
        leverage: BigInt(state.leverage),
        qty: preview.qty,
        priceUsd: limit / PRICE_SCALE,
      });
      setJustPlaced(true);
      onChange({ limitText: "" });
      onPlaced(
        isLimit
          ? `Limit order placed at ${usd(limit)}.`
          : `Opened ${long ? "long" : "short"} ${marketName} for ${usd(preview.margin)} USDC.`,
      );
    } catch (failure) {
      setError(failure instanceof TradeRequestError ? failure.message : "Could not place the order. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const buttonText = justPlaced
    ? "Order placed"
    : blocked ?? `${long ? "Long" : "Short"} ${isLimit ? `at ${usd(limit)}` : marketName}`;

  return (
    <section aria-label="Place a trade" className="min-w-0 self-start rounded-card bg-surface p-6">
      <div className="flex flex-col gap-5">
        <SegmentedToggle
          label="Side"
          options={SIDES}
          value={state.side}
          onChange={(side) => onChange({ side })}
        />

        <label className="block">
          <span className="text-muted">You put in</span>
          <span className="flex items-baseline gap-2.5 border-b border-control-line">
            <input
              inputMode="decimal"
              value={state.amountText}
              onChange={(e) => onChange({ amountText: e.target.value })}
              className="num-lg min-w-0 flex-1 bg-transparent py-1 text-[34px] outline-none"
            />
            <span className="text-muted">USDC</span>
          </span>
        </label>

        <div
          className="grid transition-all duration-700 ease-out-soft"
          style={{ gridTemplateRows: pro ? "1fr" : "0fr", opacity: pro ? 1 : 0, visibility: pro ? "visible" : "hidden" }}
        >
          <div className="overflow-hidden">
            <label className="block">
              <span className="text-muted">Limit price</span>
              <span className="flex items-baseline gap-2.5 border-b border-control-line">
                <input
                  inputMode="decimal"
                  placeholder="Market"
                  value={state.limitText}
                  onChange={(e) => onChange({ limitText: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-xl font-medium outline-none placeholder:text-muted"
                />
                <span className="text-muted">USDC</span>
              </span>
            </label>
          </div>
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
            onChange={(e) => onChange({ leverage: Number(e.target.value) })}
            className="h-8 w-full accent-text"
          />
        </label>

        <div>
          <div className="flex items-center justify-between">
            <span className="text-muted">Liquidated at</span>
            <span className="text-[22px] font-medium text-liquidation">
              {liquidation === null ? "--" : <RollingNumber value={usd(liquidation)} />}
            </span>
          </div>
          <LiquidationBar distancePct={preview.distancePct ?? 0} fullScalePct={50} className="mt-1.5" />
          <p className="text-sm text-muted">
            {preview.distancePct === null
              ? "Enter an amount to see where this trade would end."
              : `If ${marketName} ${long ? "falls" : "rises"} ${preview.distancePct.toFixed(1)}%`}
          </p>
        </div>

        <Button
          variant={justPlaced ? "primary" : long ? "long" : "short"}
          disabled={!justPlaced && (blocked !== null || submitting)}
          onClick={submit}
          className="min-h-[54px] w-full text-base"
        >
          {submitting ? "Placing…" : buttonText}
        </Button>
        {error && (
          <p role="alert" className="-mt-2 text-sm text-short">
            {error}
          </p>
        )}

        <Disclosure labels={{ closed: "Fees and size", open: "Hide details" }} open={pro ? true : undefined}>
          <dl className="pt-1.5 text-sm">
            <Row term="Position size" value={`${usd(preview.notional)} USDC`} />
            <Row term="Quantity" value={preview.qty.toString()} />
            <Row
              term={rests ? "Opening fee (maker)" : "Opening fee (taker)"}
              value={`${usd(preview.fee, 4)} USDC`}
            />
            <Row term="Available" value={available === null ? "--" : `${usd(available)} USDC`} />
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
