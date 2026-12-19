"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { NAV_ITEMS, isCurrentSection } from "./navigation";

/** Sticky bottom tabs on phones; hidden from md up where the header has the nav. */
export function MobileTabBar() {
  const pathname = usePathname() ?? "/";

  return (
    <nav
      aria-label="Sections"
      className="sticky bottom-0 mt-auto grid grid-cols-5 border-t border-line bg-bg pt-2 pb-[calc(12px+env(safe-area-inset-bottom,0px))] md:hidden"
    >
      {NAV_ITEMS.map((item) => {
        const current = isCurrentSection(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={current ? "page" : undefined}
            className={`flex min-h-[46px] flex-col items-center gap-[3px] text-xs ${current ? "text-text" : "text-muted"}`}
          >
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 26 26"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={item.icon} />
            </svg>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
