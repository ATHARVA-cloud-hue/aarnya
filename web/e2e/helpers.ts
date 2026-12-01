import type { ConsoleMessage, Page } from '@playwright/test';

/**
 * Collect console errors and uncaught exceptions so every spec can assert the
 * screen rendered cleanly, not merely that it rendered.
 *
 * Call it before `page.goto`, or the listeners miss the first paint.
 */
export function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/**
 * MapLibre falls back to software rendering under headless Chromium on some
 * machines and logs a WebGL performance warning. That is an environment
 * property, not a defect in the screen, so it is not counted as an error.
 */
export const IGNORED_CONSOLE = [/WebGL|SwiftShader|GPU stall/i];

export function realErrors(errors: string[]): string[] {
  return errors.filter((e) => !IGNORED_CONSOLE.some((r) => r.test(e)));
}
