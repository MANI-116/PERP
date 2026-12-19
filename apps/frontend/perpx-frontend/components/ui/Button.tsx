import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "long" | "short";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  // Primary: `text` fill with `bg` text.
  primary: "bg-text text-bg border border-transparent",
  // Secondary: transparent with a `control-line` border.
  secondary: "bg-transparent text-text border border-control-line",
  long: "bg-long-fill text-white border border-transparent",
  short: "bg-short-fill text-white border border-transparent",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

/** Pill button, at least 44 px high. Disabled buttons use the neutral track fill. */
export function Button({
  variant = "primary",
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={[
        "inline-flex min-h-11 items-center justify-center rounded-full px-6 font-medium",
        "transition-[transform,background-color,color] duration-200 active:scale-[0.98]",
        "disabled:cursor-not-allowed disabled:border-transparent disabled:bg-track disabled:text-muted",
        VARIANT_CLASSES[variant],
        className ?? "",
      ].join(" ")}
      {...props}
    />
  );
}
