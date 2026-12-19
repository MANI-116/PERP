import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import { Button } from "./Button";
import { Disclosure } from "./Disclosure";
import { SegmentedToggle } from "./SegmentedToggle";

describe("Button", () => {
  it("should default to type=button so it never submits a form by accident", () => {
    render(<Button>Long Bitcoin</Button>);

    expect(screen.getByRole("button", { name: "Long Bitcoin" }).getAttribute("type")).toBe("button");
  });

  it("should be a pill at least 44px high (touch target)", () => {
    render(<Button>Close</Button>);

    const className = screen.getByRole("button").className;
    expect(className).toContain("rounded-full");
    expect(className).toContain("min-h-11");
  });

  it.each([
    ["primary", ["bg-text", "text-bg"]],
    ["secondary", ["bg-transparent", "border-control-line"]],
    ["long", ["bg-long-fill", "text-white"]],
    ["short", ["bg-short-fill", "text-white"]],
  ] as const)("should style the %s variant from the design tokens", (variant, classes) => {
    render(<Button variant={variant}>Go</Button>);

    const className = screen.getByRole("button").className;
    for (const token of classes) expect(className).toContain(token);
  });

  it("should not fire when disabled", () => {
    const onClick = mock(() => {});
    render(
      <Button disabled onClick={onClick}>
        Enter an amount
      </Button>,
    );

    fireEvent.click(screen.getByRole("button"));

    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("SegmentedToggle", () => {
  const options = [
    { value: "simple", label: "Simple" },
    { value: "pro", label: "Pro" },
  ] as const;

  it("should name the group and mark the selected option as pressed", () => {
    render(<SegmentedToggle label="View" options={options} value="pro" onChange={() => {}} />);

    expect(screen.getByRole("group", { name: "View" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Pro" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Simple" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("should report the chosen option", () => {
    const onChange = mock<(value: string) => void>(() => {});
    render(<SegmentedToggle label="View" options={options} value="simple" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Pro" }));

    expect(onChange).toHaveBeenCalledWith("pro");
  });

  it("should slide the thumb under the selected option", () => {
    const { container } = render(
      <SegmentedToggle label="View" options={options} value="pro" onChange={() => {}} />,
    );

    const thumb = container.querySelector<HTMLElement>("[data-part='thumb']");
    expect(thumb?.style.transform).toBe("translateX(100%)");
  });
});

describe("Disclosure", () => {
  function Example({ open }: { open?: boolean }) {
    const [typed, setTyped] = useState("");
    return (
      <Disclosure labels={{ closed: "Fees and size", open: "Hide details" }} open={open}>
        <label>
          Note
          <input value={typed} onChange={(event) => setTyped(event.target.value)} />
        </label>
      </Disclosure>
    );
  }

  it("should start closed and hide its content", () => {
    const { container } = render(<Example />);

    const toggle = screen.getByRole("button", { name: "Fees and size" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    const panel = container.querySelector<HTMLElement>("[data-part='panel']");
    expect(panel?.style.gridTemplateRows).toBe("0fr");
    expect(panel?.style.visibility).toBe("hidden");
  });

  it("should open on click and switch its label", () => {
    const { container } = render(<Example />);

    fireEvent.click(screen.getByRole("button", { name: "Fees and size" }));

    expect(screen.getByRole("button", { name: "Hide details" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
    const panel = container.querySelector<HTMLElement>("[data-part='panel']");
    expect(panel?.style.gridTemplateRows).toBe("1fr");
    expect(panel?.style.visibility).toBe("visible");
  });

  it("should point the toggle at the panel it controls", () => {
    const { container } = render(<Example />);

    const controls = screen.getByRole("button").getAttribute("aria-controls");
    expect(container.querySelector(`#${CSS.escape(controls ?? "")}`)?.getAttribute("data-part")).toBe(
      "panel",
    );
  });

  it("should keep typed values when closed and reopened", () => {
    render(<Example />);
    fireEvent.click(screen.getByRole("button"));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "0.25" } });

    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByRole("button"));

    expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe("0.25");
  });

  it("should stay open and drop its toggle when forced open (Pro view)", () => {
    const { container } = render(<Example open />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector<HTMLElement>("[data-part='panel']")?.style.visibility).toBe(
      "visible",
    );
  });
});
