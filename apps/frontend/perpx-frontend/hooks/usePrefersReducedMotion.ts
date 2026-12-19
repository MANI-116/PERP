"use client";

import { useMediaQuery } from "./useMediaQuery";

/**
 * True when the user has asked the OS for reduced motion. Components use it
 * to render rolling numbers and charts statically (U6). On the server it is
 * false; the CSS media query in globals.css covers the first paint.
 */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}
