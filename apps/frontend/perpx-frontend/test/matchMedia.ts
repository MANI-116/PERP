/**
 * Test helper: replace window.matchMedia so `(prefers-reduced-motion: reduce)`
 * answers as the test wants, and can flip while a component is mounted.
 */
export function mockReducedMotion(initial: boolean) {
  const original = window.matchMedia;
  let reduced = initial;
  const listeners = new Set<() => void>();

  window.matchMedia = ((query: string) => {
    const isMotionQuery = query.includes("prefers-reduced-motion");
    return {
      get matches() {
        return isMotionQuery ? reduced : false;
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      addListener: (listener: () => void) => listeners.add(listener),
      removeListener: (listener: () => void) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  return {
    set(next: boolean) {
      reduced = next;
      for (const listener of listeners) listener();
    },
    restore() {
      window.matchMedia = original;
    },
  };
}
