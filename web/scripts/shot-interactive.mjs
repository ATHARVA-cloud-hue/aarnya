/**
 * Screenshot a route after performing an interaction, so panels that only
 * appear on selection (the register's detail drawer, the alert composer) are
 * captured in their real state rather than empty.
 *
 * Usage:
 *   node scripts/shot-interactive.mjs --route /register --click "[data-testid=register-row]" --out register-drawer.png
 */

import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const route = flag('route', '/register');
const width = Number(flag('width', '1600'));
const height = Number(flag('height', '950'));
const selector = flag('click', '');
const nth = Number(flag('nth', '0'));
const out = flag('out', 'interactive.png');
const settle = Number(flag('settle', '2500'));
const base = flag('base', 'http://localhost:5173');

const outDir = path.resolve('screenshots');
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: 1,
});

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

await page.goto(`${base}${route}`, {
  waitUntil: 'domcontentloaded',
  timeout: 60_000,
});
await page.waitForTimeout(settle);

if (selector) {
  const target = page.locator(selector).nth(nth);
  await target.waitFor({ state: 'visible', timeout: 20_000 });
  await target.click();
  await page.waitForTimeout(1600);
}

const file = path.join(outDir, out);
await page.screenshot({ path: file });

const metrics = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}));

console.log(`${route} ${width}x${height}`);
console.log(`  file        ${file}`);
console.log(
  `  overflow-x  ${metrics.scrollWidth > metrics.clientWidth + 1 ? 'FAIL' : 'none'}`,
);
console.log(`  console     ${errors.length === 0 ? 'clean' : errors.length}`);
for (const e of errors) console.log(`    ! ${e}`);

await browser.close();
process.exit(errors.length > 0 ? 1 : 0);
