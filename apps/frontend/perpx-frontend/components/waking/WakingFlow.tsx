"use client";

import type { ReactNode } from "react";

import type { ProbeDeps } from "@/lib/waking/probes";
import type { ServiceId } from "@/lib/waking/state";
import { useWaking } from "@/lib/waking/useWaking";
import { WakingScreen } from "./WakingScreen";

export type WakingFlowProps = {
  onReady: (result: { waited: boolean }) => void;
  /** The line under "Ready when you are". */
  readyText?: string;
  /** Shown once everything is awake. */
  children?: ReactNode;
  deps?: ProbeDeps;
  urls?: Record<ServiceId, string>;
};

/**
 * Checks the three services, shows the Waking screen only if they do not all answer within 800 ms, and
 * renders `children` once they are awake. While the quick check runs, the page stays empty rather than
 * flashing the screen.
 */
export function WakingFlow({ onReady, readyText = "Everything is awake.", children, deps, urls }: WakingFlowProps) {
  const { mode, state, now, retry, continueNow } = useWaking({ onReady, deps, urls });

  if (mode === "checking") {
    return (
      <div aria-busy="true" className="min-h-dvh">
        <span className="sr-only">Checking the exchange</span>
      </div>
    );
  }
  if (mode === "waiting") {
    return <WakingScreen state={state} now={now} readyText={readyText} onStart={continueNow} onRetry={retry} />;
  }
  return <>{children}</>;
}
