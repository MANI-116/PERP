"use client";

import { useId, useState, type ReactNode } from "react";

type DisclosureProps = {
  /** Toggle text while closed and while open. */
  labels: { closed: string; open: string };
  children: ReactNode;
  /**
   * Force the panel open (e.g. Pro view shows the details permanently).
   * When true the toggle is not rendered.
   */
  open?: boolean;
  defaultOpen?: boolean;
  className?: string;
};

/**
 * "Extra detail opens on click". The panel animates its height with the
 * grid-template-rows 0fr → 1fr technique, and stays mounted while closed so
 * anything typed inside is kept. Closed content is hidden from focus and
 * screen readers through `visibility: hidden`.
 */
export function Disclosure({
  labels,
  children,
  open: forcedOpen,
  defaultOpen = false,
  className,
}: DisclosureProps) {
  const [userOpen, setUserOpen] = useState(defaultOpen);
  const panelId = useId();
  const isOpen = forcedOpen || userOpen;

  return (
    <div className={className}>
      {!forcedOpen && (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setUserOpen((open) => !open)}
          className="mx-auto block min-h-11 border-0 bg-transparent p-0 font-medium text-muted underline decoration-control-line underline-offset-[5px]"
        >
          {isOpen ? labels.open : labels.closed}
        </button>
      )}
      <div
        id={panelId}
        data-part="panel"
        className="grid grid-cols-[minmax(0,1fr)]"
        style={{
          gridTemplateRows: isOpen ? "1fr" : "0fr",
          opacity: isOpen ? 1 : 0,
          visibility: isOpen ? "visible" : "hidden",
          transition: "all var(--dur-layout) var(--ease)",
        }}
      >
        <div className="overflow-hidden">{children}</div>
      </div>
    </div>
  );
}
