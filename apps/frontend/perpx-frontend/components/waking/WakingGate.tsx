"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { isCurrentSection } from "@/components/shell/navigation";
import { WakingFlow } from "./WakingFlow";

/** Sections that work without the backend, so they never wait for it. Risk has a sample crash simulator. */
const NO_BACKEND_NEEDED = ["/risk"];

/** Once the services were seen awake on this page load, later navigations do not check again. */
let seenAwake = false;

/**
 * Replaces the old BackendGate for the signed-in pages: the Waking screen until the backend services are
 * awake, then the page. If the screen had to wait, the page's server data is fetched again, because the
 * first server render ran while the backend was asleep.
 */
export function WakingGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [awake, setAwake] = useState(seenAwake);

  if (awake || NO_BACKEND_NEEDED.some((href) => isCurrentSection(pathname, href))) return <>{children}</>;

  return (
    <WakingFlow
      onReady={({ waited }) => {
        seenAwake = true;
        setAwake(true);
        if (waited) router.refresh();
      }}
    >
      {children}
    </WakingFlow>
  );
}
