/**
 * Screenshot a Aarnya route at a given viewport, and report anything that
 * would fail the section 7 and section 11 rules of the build brief: a
 * horizontal scrollbar, or a console error.
 *
 * Usage (the dev server must already be running):
 *   node scripts/screenshot.mjs --route /command --width 1600 --height 950
 *   node scripts/screenshot.mjs --all        # every built route, 4 widths
 */

import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const args = process.argv.slice(2);

function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

/** The widths section 7 requires to be free of horizontal scrolling. */
const WIDTHS = [1920, 1600, 1366, 1280];

const baseUrl = flag('base', 'http://localhost:5173');
const outDir = path.resolve(flag('out', 'screenshots'));
const settle = Number(flag('settle', '3500'));

const jobs = [];
if (args.includes('--all')) {
  for (const width of WIDTHS) {
    jobs.push({
      route: flag('route', '/command'),
      width,
      height: Math.round(width * 0.594), // ~16:9.5, a realistic laptop
    });
  }
} else {
  jobs.push({
    route: flag('route', '/command'),
    width: Number(flag('width', '1600')),
    height: Number(flag('height', '950')),
  });
}

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch();
let failures = 0;

for (const job of jobs) {
  const page = await browser.newPage({
    viewport: { width: job.width, height: job.height },
    deviceScaleFactor: 1,
  });

  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

  const url = `${baseUrl}${job.route}`;
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 });
  } catch (cause) {
    // networkidle never settles if a tile server keeps retrying; fall back.
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    void cause;
  }
  // Give MapLibre its first paint and Recharts time to measure containers.
  await page.waitForTimeout(settle);

  const name = `${job.route.replace(/\//g, '') || 'index'}-${job.width}x${job.height}.png`;
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }));

  const overflowX = metrics.scrollWidth > metrics.clientWidth + 1;
  const overflowY = metrics.scrollHeight > metrics.clientHeight + 1;
  if (overflowX || errors.length > 0) failures += 1;

  console.log(
    [
      `${job.route}  ${job.width}x${job.height}`,
      `  file          ${file}`,
      `  scroll        ${metrics.scrollWidth}x${metrics.scrollHeight} vs viewport ${metrics.clientWidth}x${metrics.clientHeight}`,
      `  overflow-x    ${overflowX ? 'FAIL' : 'none'}`,
      `  overflow-y    ${overflowY ? 'present' : 'none'}`,
      `  console       ${errors.length === 0 ? 'clean' : `${errors.length} error(s)`}`,
      ...errors.map((e) => `    ! ${e}`),
    ].join('\n'),
  );

  await page.close();
}

await browser.close();
process.exit(failures > 0 ? 1 : 0);
