import { describe, expect, it } from "bun:test";
import { render } from "@testing-library/react";

import { LiquidationBar } from "./LiquidationBar";

function parts(container: HTMLElement) {
  return {
    marker: container.querySelector<HTMLElement>("[data-part='marker']"),
    dot: container.querySelector<HTMLElement>("[data-part='dot']"),
  };
}

/**
 * The bar shows how far the price is from liquidation. The amber marker at the
 * left edge is the liquidation price. The dot is where the price is now.
 */
describe("LiquidationBar", () => {
  it("should place the dot proportionally to the distance from liquidation", () => {
    // 10% away on a 40% full scale → a quarter of the way along.
    const { container } = render(<LiquidationBar distancePct={10} fullScalePct={40} />);

    expect(parts(container).dot?.style.left).toBe("25%");
  });

  it("should put the dot on the marker when the position is liquidated", () => {
    const { container } = render(<LiquidationBar distancePct={-1.2} />);

    expect(parts(container).dot?.style.left).toBe("0%");
  });

  it("should keep a live position visibly off the marker", () => {
    // 0.1% away is still alive: the dot must not sit on the liquidation line.
    const { container } = render(<LiquidationBar distancePct={0.1} fullScalePct={50} />);

    expect(parts(container).dot?.style.left).toBe("2%");
  });

  it("should stop the dot short of the right edge when very far away", () => {
    const { container } = render(<LiquidationBar distancePct={300} fullScalePct={50} />);

    expect(parts(container).dot?.style.left).toBe("97%");
  });

  it("should always draw the liquidation marker in amber", () => {
    const { container } = render(<LiquidationBar distancePct={40} />);

    expect(parts(container).marker?.className).toContain("bg-liquidation");
  });

  it("should colour the dot amber only when the position is near liquidation (U3)", () => {
    const near = render(<LiquidationBar distancePct={2} nearPct={3} />);
    expect(parts(near.container).dot?.className).toContain("bg-liquidation");
    near.unmount();

    const far = render(<LiquidationBar distancePct={12} nearPct={3} />);
    expect(parts(far.container).dot?.className).not.toContain("bg-liquidation");
    expect(parts(far.container).dot?.className).toContain("bg-text");
  });

  it("should be decorative by default because the distance is stated in text nearby", () => {
    const { container } = render(<LiquidationBar distancePct={12} />);

    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
});
