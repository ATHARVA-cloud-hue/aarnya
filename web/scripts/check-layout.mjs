/**
 * Layout checker.
 *
 * Finds every element whose content is clipped by its own box -- text cut off
 * mid-line, a row hidden below the fold of a panel -- plus any horizontal
 * page overflow. Section 7 of the build brief forbids a screen that scrolls
 * sideways and forbids panels that do not fit their content; this is how that
 * gets verified rather than eyeballed.
 *
 * Truncation that is deliberate (a single line ending in an ellipsis) is not
 * reported: `white-space: nowrap` with `text-overflow: ellipsis` is a design
 * decision, not a defect.
 *
 * Usage (dev server must be running):
 *   node scripts/check-layout.mjs --route /command --width 1600 --height 950
 */

import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const flag = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

const route = flag('route', '/command');
const widths = flag('widths', '1920,1600,1366,1280')
  .split(',')
  .map(Number);
const height = Number(flag('height', '950'));
const base = flag('base', 'http://localhost:5173');

const browser = await chromium.launch();
let failed = 0;

for (const width of widths) {
  const page = await browser.newPage({ viewport: { width, height } });
  const consoleErrors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  await page.goto(`${base}${route}`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page.waitForTimeout(3000);

  const report = await page.evaluate(() => {
    const clipped = [];
    const root = document.querySelector('main') ?? document.body;
    for (const el of root.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      const hiddenY =
        style.overflowY === 'hidden' &&
        el.scrollHeight - el.clientHeight > 2;
      const hiddenX =
        style.overflowX === 'hidden' &&
        el.scrollWidth - el.clientWidth > 2 &&
        // A deliberate one-line ellipsis is not a defect.
        !(style.whiteSpace === 'nowrap' && style.textOverflow === 'ellipsis');

      if (!hiddenY && !hiddenX) continue;

      clipped.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className?.toString() ?? '').slice(0, 72),
        axis: hiddenY ? 'y' : 'x',
        client: hiddenY ? el.clientHeight : el.clientWidth,
        scroll: hiddenY ? el.scrollHeight : el.scrollWidth,
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 48),
      });
    }
    return {
      clipped,
      doc: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      },
    };
  });

  const overflowX = report.doc.scrollWidth > report.doc.clientWidth + 1;
  const bad = report.clipped.length > 0 || overflowX || consoleErrors.length > 0;
  if (bad) failed += 1;

  console.log(`\n${route} @ ${width}x${height}`);
  console.log(`  horizontal page overflow : ${overflowX ? 'FAIL' : 'none'}`);
  console.log(`  console errors           : ${consoleErrors.length}`);
  for (const e of consoleErrors) console.log(`    ! ${e}`);
  console.log(`  clipped elements         : ${report.clipped.length}`);
  for (const c of report.clipped) {
    console.log(
      `    ! [${c.axis}] ${c.tag}.${c.cls}\n        ${c.client} < ${c.scroll}  "${c.text}"`,
    );
  }

  await page.close();
}

await browser.close();
process.exit(failed > 0 ? 1 : 0);
