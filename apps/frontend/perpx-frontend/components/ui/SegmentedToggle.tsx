"use client";

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** Thumb fill while this option is selected, e.g. "bg-long-fill". */
  thumbClassName?: string;
  /** Text colour of this option while selected. */
  selectedTextClassName?: string;
};

type SegmentedToggleProps<T extends string> = {
  /** Accessible name of the group, e.g. "View" or "Side". */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
};

/**
 * A pill of equal-width options with a thumb that slides under the selected
 * one. Used for Simple / Pro and Long / Short. Each option is a toggle button
 * with aria-pressed.
 */
export function SegmentedToggle<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedToggleProps<T>) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const selected = options[selectedIndex];

  return (
    <div
      role="group"
      aria-label={label}
      className={`relative grid rounded-full p-1 ${className ?? "bg-surface"}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <div
        data-part="thumb"
        aria-hidden="true"
        className={`absolute inset-y-1 left-1 rounded-full ${selected?.thumbClassName ?? "bg-thumb"}`}
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          transform: `translateX(${selectedIndex * 100}%)`,
          transition: "transform var(--dur-fade) var(--ease), background-color var(--dur-fade)",
        }}
      />
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={[
              "relative min-h-10 rounded-full border-0 bg-transparent px-4 text-sm font-medium",
              "transition-colors duration-300",
              isSelected ? (option.selectedTextClassName ?? "text-text") : "text-muted",
            ].join(" ")}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
