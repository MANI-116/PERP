export type NavItem = {
  href: string;
  label: string;
  /** SVG path for the mobile tab icon (26×26 viewBox, stroked). */
  icon: string;
};

/** Main sections, in display order. The header shows the first four. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/markets", label: "Markets", icon: "M4 19V9M10 19V5M16 19v-7M22 19V8" },
  { href: "/trade", label: "Trade", icon: "M3 17l6-6 5 4 9-10" },
  { href: "/portfolio", label: "Portfolio", icon: "M13 3a10 10 0 1010 10H13z" },
  { href: "/risk", label: "Risk", icon: "M13 3l10 18H3z" },
  { href: "/wallet", label: "Wallet", icon: "M3 7h20v14H3zM3 7l14-4v4" },
];

export const HEADER_NAV_ITEMS = NAV_ITEMS.slice(0, 4);

/** True on the section's own page and on pages nested under it. */
export function isCurrentSection(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
