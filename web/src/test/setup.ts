import '@testing-library/jest-dom/vitest';

/**
 * Vitest setup.
 *
 * jsdom has no WebGL, so MapLibre cannot initialise under unit test. Rather
 * than mock the whole library, unit tests cover the pure selectors and the
 * presentational panels; the map itself is exercised end-to-end by Playwright
 * in a real browser, which is the only place a WebGL regression would show up
 * anyway.
 */

// ResizeObserver is used by Recharts' ResponsiveContainer and is absent in jsdom.
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver =
    ResizeObserverStub;
}

// matchMedia is absent in jsdom and is touched by some chart internals.
if (!globalThis.matchMedia) {
  Object.defineProperty(globalThis, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
