import Link from "next/link";

/** "Perp" followed by the accent-and-white X mark. */
export function Logo() {
  return (
    <Link
      href="/"
      aria-label="PerpX home"
      className="flex min-h-11 items-center gap-px text-xl font-semibold tracking-[-0.02em] text-text hover:text-text"
    >
      Perp
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" className="mt-0.5">
        <path d="M3 17L17 3" stroke="var(--color-accent)" strokeWidth="2.6" />
        <path d="M3 3L17 17" stroke="var(--color-text)" strokeWidth="2.6" />
      </svg>
    </Link>
  );
}
