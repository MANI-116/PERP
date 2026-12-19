"use client";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

const DIGIT_STACK = "0\n1\n2\n3\n4\n5\n6\n7\n8\n9";

type RollingNumberProps = {
  /** The already formatted value, e.g. "98,412.5". */
  value: string;
  className?: string;
};

/**
 * A number whose digits roll to their new value (0.6 s). Each digit is a
 * column of 0–9 shifted vertically; separators stay still.
 *
 * Screen readers get the whole value from the label; the moving columns are
 * hidden from them. Under reduced motion it renders plain text.
 */
export function RollingNumber({ value, className }: RollingNumberProps) {
  const reducedMotion = usePrefersReducedMotion();

  if (reducedMotion) {
    return (
      <span role="img" aria-label={value} className={className}>
        {value}
      </span>
    );
  }

  const characters = [...value];

  return (
    <span
      role="img"
      aria-label={value}
      className={`inline-flex overflow-hidden ${className ?? ""}`}
      style={{ height: "1.15em", lineHeight: "1.15em" }}
    >
      {characters.map((character, index) => {
        // Key from the right so units, tens… keep their element (and animate)
        // when the number gains or loses a leading digit.
        const key = characters.length - index;

        if (!/\d/.test(character)) {
          return (
            <span key={key} data-part="static" aria-hidden="true" className="whitespace-pre">
              {character}
            </span>
          );
        }

        return (
          <span
            key={key}
            data-part="digit-column"
            aria-hidden="true"
            className="block h-max whitespace-pre"
            style={{
              transform: `translateY(-${Number(character) * 10}%)`,
              transition: "transform var(--dur-number) var(--ease)",
            }}
          >
            {DIGIT_STACK}
          </span>
        );
      })}
    </span>
  );
}
