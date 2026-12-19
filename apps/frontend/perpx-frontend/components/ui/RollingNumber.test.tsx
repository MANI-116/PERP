import { afterEach, describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";

import { RollingNumber } from "./RollingNumber";
import { mockReducedMotion } from "@/test/matchMedia";

function columns(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>("[data-part='digit-column']"));
}

describe("RollingNumber", () => {
  let restore: (() => void) | undefined;

  afterEach(() => {
    restore?.();
  });

  it("should expose the whole formatted value to assistive technology", () => {
    restore = mockReducedMotion(false).restore;
    render(<RollingNumber value="98,412.5" />);

    expect(screen.getByRole("img", { name: "98,412.5" })).toBeDefined();
  });

  it("should hide the moving digit columns from assistive technology", () => {
    restore = mockReducedMotion(false).restore;
    const { container } = render(<RollingNumber value="98,412.5" />);

    const digitColumns = columns(container);
    expect(digitColumns.length).toBe(6);
    for (const column of digitColumns) {
      expect(column.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("should move each column to show its digit", () => {
    restore = mockReducedMotion(false).restore;
    const { container } = render(<RollingNumber value="90.5" />);

    // A column stacks 0-9; digit d sits d tenths of the way down.
    expect(columns(container).map((column) => column.style.transform)).toEqual([
      "translateY(-90%)",
      "translateY(-0%)",
      "translateY(-50%)",
    ]);
  });

  it("should keep separators as static characters", () => {
    restore = mockReducedMotion(false).restore;
    const { container } = render(<RollingNumber value="-1,382.00" />);

    const statics = Array.from(container.querySelectorAll("[data-part='static']")).map(
      (node) => node.textContent,
    );
    expect(statics).toEqual(["-", ",", "."]);
  });

  it("should keep the same column elements when the value changes, so they can animate", () => {
    restore = mockReducedMotion(false).restore;
    const { container, rerender } = render(<RollingNumber value="98,412.5" />);
    const lastColumnBefore = columns(container).at(-1);

    rerender(<RollingNumber value="98,413.0" />);

    const lastColumnAfter = columns(container).at(-1);
    expect(lastColumnAfter).toBe(lastColumnBefore);
    expect(lastColumnAfter?.style.transform).toBe("translateY(-0%)");
  });

  it("should render plain text without moving parts under reduced motion", () => {
    restore = mockReducedMotion(true).restore;
    const { container } = render(<RollingNumber value="98,412.5" />);

    expect(columns(container).length).toBe(0);
    expect(screen.getByRole("img", { name: "98,412.5" }).textContent).toBe("98,412.5");
  });
});
