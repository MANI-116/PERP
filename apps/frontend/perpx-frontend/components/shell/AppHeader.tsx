"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "./Logo";
import { HEADER_SLOT_ATTRIBUTE } from "./HeaderSlot";
import { HEADER_NAV_ITEMS, isCurrentSection } from "./navigation";

type AppHeaderProps = {
  isLoggedIn: boolean;
  /** The test account is open: the Test mode badge must always show. */
  testMode: boolean;
  /** Available balance, already formatted, or null while unknown. */
  balance: string | null;
  onLogout: () => void;
};

const linkBase = "flex min-h-11 items-center font-medium";

/**
 * Site header. Desktop: logo, main sections, page controls, Test mode,
 * balance. Mobile: logo and Test mode; sections live in the tab bar.
 */
export function AppHeader({ isLoggedIn, testMode, balance, onLogout }: AppHeaderProps) {
  const pathname = usePathname() ?? "/";

  return (
    <header className="flex flex-wrap items-center gap-x-8 py-[18px]">
      <Logo />

      <nav aria-label="Main" className="mx-auto hidden flex-wrap gap-x-7 md:flex">
        {HEADER_NAV_ITEMS.map((item) => {
          const current = isCurrentSection(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={`${linkBase} ${current ? "text-text" : "text-muted hover:text-accent"}`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div {...{ [HEADER_SLOT_ATTRIBUTE]: "" }} className="flex items-center empty:hidden" />

      <div className="ml-auto flex items-center gap-x-6 md:ml-0">
        {testMode && (
          <button
            type="button"
            onClick={onLogout}
            aria-label="Test mode. Leave test mode"
            className="flex min-h-11 items-center gap-2 border-0 bg-transparent p-0 text-sm text-accent"
          >
            <span aria-hidden="true" className="h-[7px] w-[7px] rounded-full bg-accent" />
            Test mode
          </button>
        )}

        {isLoggedIn ? (
          <>
            <Link href="/wallet" className={`${linkBase} hidden whitespace-nowrap text-text hover:text-accent md:flex`}>
              {`${balance ?? "--"} USDC`}
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="hidden min-h-11 border-0 bg-transparent p-0 text-sm text-muted hover:text-text md:block"
            >
              Log out
            </button>
          </>
        ) : (
          <Link href="/login" className={`${linkBase} text-text hover:text-accent`}>
            Log in
          </Link>
        )}
      </div>
    </header>
  );
}
