import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";

let pathname = "/trade/BTC-PERP";
// useRouter too: module mocks are shared across test files, and other components under test use it.
mock.module("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} }),
}));

const { AppHeader } = await import("./AppHeader");
const { MobileTabBar } = await import("./MobileTabBar");
const { HeaderSlot } = await import("./HeaderSlot");

function renderHeader(overrides: Partial<Parameters<typeof AppHeader>[0]> = {}) {
  return render(
    <AppHeader isLoggedIn testMode={false} balance="11,128.00" onLogout={() => {}} {...overrides} />,
  );
}

describe("AppHeader", () => {
  it("should link the logo home with an accessible name", () => {
    renderHeader();

    expect(screen.getByRole("link", { name: "PerpX home" }).getAttribute("href")).toBe("/");
  });

  it("should offer the four main sections", () => {
    renderHeader();

    const nav = screen.getByRole("navigation", { name: "Main" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Markets", "/markets"],
      ["Trade", "/trade"],
      ["Portfolio", "/portfolio"],
      ["Risk", "/risk"],
    ]);
  });

  it("should mark the current section, including nested routes", () => {
    pathname = "/trade/ETH-PERP";
    renderHeader();

    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Trade" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Markets" }).getAttribute("aria-current")).toBeNull();
  });

  it("should not mark a section whose name is only a prefix of the path", () => {
    pathname = "/marketsx";
    renderHeader();

    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Markets" }).getAttribute("aria-current")).toBeNull();
  });

  it("should show the balance in USDC as a link to the wallet", () => {
    renderHeader({ balance: "11,128.00" });

    const link = screen.getByRole("link", { name: "11,128.00 USDC" });
    expect(link.getAttribute("href")).toBe("/wallet");
  });

  it("should show a placeholder while the balance is unknown rather than a fake zero", () => {
    renderHeader({ balance: null });

    expect(screen.getByRole("link", { name: "-- USDC" })).toBeDefined();
  });

  it("should always show Test mode while the test account is open", () => {
    renderHeader({ testMode: true });

    expect(screen.getByRole("button", { name: "Test mode. Leave test mode" })).toBeDefined();
  });

  it("should not show Test mode for a normal account", () => {
    renderHeader({ testMode: false });

    expect(screen.queryByRole("button", { name: /Test mode/ })).toBeNull();
  });

  it("should leave test mode by logging out", () => {
    const onLogout = mock(() => {});
    renderHeader({ testMode: true, onLogout });

    fireEvent.click(screen.getByRole("button", { name: "Test mode. Leave test mode" }));

    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("should offer Log out", () => {
    const onLogout = mock(() => {});
    renderHeader({ onLogout });

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("should offer Log in instead of account controls when signed out", () => {
    renderHeader({ isLoggedIn: false });

    expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login");
    expect(screen.queryByRole("button", { name: "Log out" })).toBeNull();
    expect(screen.queryByRole("link", { name: /USDC/ })).toBeNull();
  });
});

describe("MobileTabBar", () => {
  it("should offer five tabs including the wallet", () => {
    pathname = "/wallet";
    render(<MobileTabBar />);

    const links = within(screen.getByRole("navigation", { name: "Sections" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Markets",
      "Trade",
      "Portfolio",
      "Risk",
      "Wallet",
    ]);
    expect(screen.getByRole("link", { name: "Wallet" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("HeaderSlot", () => {
  it("should place page controls (like Simple / Pro) inside the header", () => {
    renderHeader();
    render(
      <HeaderSlot>
        <button type="button">Pro</button>
      </HeaderSlot>,
    );

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("button", { name: "Pro" })).toBeDefined();
  });
});
