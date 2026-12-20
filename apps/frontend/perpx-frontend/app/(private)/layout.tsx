import type { Metadata } from "next";
import { cookies } from "next/headers";
import jwt from "jsonwebtoken";

import { AppShell } from "@/components/shell/AppShell";
import { WakingGate } from "@/components/waking/WakingGate";
import { LOGGED_OUT_USER, Provider, type UserInfo } from "@/providers/userState";
import "../globals.css";

export const metadata: Metadata = {
  title: "PerpX — Perpetual Futures Exchange",
  description: "Real-time perpetual futures trading with limit and market orders",
  icons: {
    icon: [
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-64.png", sizes: "64x64", type: "image/png" },
      { url: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/apple-touch-icon-180.png",
  },
};

/** Claims the backend puts in the session token. */
type SessionClaims = {
  userId: string;
  username: string;
  name?: string;
  /** Set on one-click test accounts; the header then always shows Test mode. */
  isDemo?: boolean;
};

async function readSession(): Promise<{ user: UserInfo; isDemo: boolean }> {
  const passcode = process.env.JWT_PASS;
  if (!passcode) return { user: LOGGED_OUT_USER, isDemo: false };

  // Outside the try: Next signals per-request rendering by throwing from
  // cookies(), and that must not be swallowed.
  const token = (await cookies()).get("Authorization")?.value;
  if (!token) return { user: LOGGED_OUT_USER, isDemo: false };

  try {
    const claims = jwt.verify(token, passcode) as SessionClaims;
    return {
      user: { name: claims.name || claims.username, isLoggedIn: true, userId: claims.userId },
      isDemo: claims.isDemo === true,
    };
  } catch (error) {
    console.log("layout: invalid session", error);
    return { user: LOGGED_OUT_USER, isDemo: false };
  }
}

export default async function PrivateLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { user, isDemo } = await readSession();

  return (
    <Provider initialUser={user}>
      {/* The Waking screen replaces the whole shell until the backend services answer. */}
      <WakingGate>
        <AppShell testMode={isDemo}>{children}</AppShell>
      </WakingGate>
    </Provider>
  );
}
