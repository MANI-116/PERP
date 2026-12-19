"use client";

import { useContext, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { logout } from "@/app/actions/auth";
import { useAvailableBalance } from "@/hooks/useAvailableBalance";
import { useThrottledValue } from "@/hooks/useThrottledValue";
import { ENGINE_PRICE_SCALE, formatUnits } from "@/lib/format";
import { LOGGED_OUT_USER, UserContext } from "@/providers/userState";
import { AppHeader } from "./AppHeader";
import { MobileTabBar } from "./MobileTabBar";

/** Header, page and mobile tab bar for every screen in the app. */
export function AppShell({ testMode, children }: { testMode: boolean; children: ReactNode }) {
  const { user, setUser } = useContext(UserContext);
  const router = useRouter();
  const rawBalance = useThrottledValue(useAvailableBalance(user.isLoggedIn));
  const balance = rawBalance === null ? null : formatUnits(rawBalance, ENGINE_PRICE_SCALE, 2);

  async function handleLogout() {
    try {
      await logout();
    } finally {
      setUser(LOGGED_OUT_USER);
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="page-wrapper">
        <AppHeader
          isLoggedIn={user.isLoggedIn}
          testMode={user.isLoggedIn && testMode}
          balance={balance}
          onLogout={handleLogout}
        />
      </div>
      <main className="page-wrapper flex-1 pb-16">{children}</main>
      <MobileTabBar />
    </div>
  );
}
