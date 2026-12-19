import { describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";

describe("test environment", () => {
  it("should render React into a DOM when the preload is active", () => {
    render(<p>ready</p>);

    expect(screen.getByText("ready").tagName).toBe("P");
  });
});
