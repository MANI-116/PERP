/** Closest a live position's dot gets to the liquidation marker, in % of the bar. */
const MIN_LIVE_POSITION = 2;
/** Furthest the dot goes, so it never touches the right edge. */
const MAX_POSITION = 97;

type LiquidationBarProps = {
  /**
   * How far the current price is from the liquidation price, in percent of
   * the current price. Zero or below means liquidated. The caller computes it
   * with the shared domain function; this component does no margin maths.
   */
  distancePct: number;
  /** Distance at which the dot reaches the far end of the bar. */
  fullScalePct?: number;
  /** Below this distance the dot turns amber to warn. */
  nearPct?: number;
  /** Give the bar its own accessible name when no nearby text states the distance. */
  label?: string;
  className?: string;
};

/**
 * Track with the liquidation price as an amber marker on the left and a dot
 * for the current price. Amber is used only for liquidation (U3).
 */
export function LiquidationBar({
  distancePct,
  fullScalePct = 50,
  nearPct = 3,
  label,
  className,
}: LiquidationBarProps) {
  const liquidated = !(distancePct > 0);
  const position = liquidated
    ? 0
    : Math.min(
        MAX_POSITION,
        Math.max(MIN_LIVE_POSITION, (distancePct / fullScalePct) * 100),
      );
  const near = distancePct < nearPct;

  return (
    <div
      className={`relative h-6 ${className ?? ""}`}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <div className="absolute inset-x-0 top-[11px] h-0.5 bg-track" />
      <div data-part="marker" className="absolute left-0 top-[5px] h-3.5 w-0.5 bg-liquidation" />
      <div
        data-part="dot"
        className={`absolute top-[5px] -ml-[7px] h-3.5 w-3.5 rounded-full ${near ? "bg-liquidation" : "bg-text"}`}
        style={{
          left: `${Number(position.toFixed(2))}%`,
          transition: "left var(--dur-fade) var(--ease), background-color var(--dur-fade)",
        }}
      />
    </div>
  );
}
