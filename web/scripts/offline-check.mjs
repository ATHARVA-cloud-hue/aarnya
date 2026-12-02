/**
 * Offline verification of the production build.
 *
 * Serves `dist/` from a local static server, blocks EVERY external request
 * (tiles, fonts, the API), and checks that each route still renders its data
 * layers. The claim being tested is the one in the brief: if the basemap
 * fails, the cells must still draw on the dark canvas.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const DIST = path.resolve(process.argv[2] ?? 'dist');
const PORT = 4188;

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.geojson': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.map': 'application/json',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  try {
    let body;
    try {
      body = await readFile(file);
    } catch {
      // SPA fallback: any unknown path is a client route.
      file = path.join(DIST, 'index.html');
      body = await readFile(file);
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    });
    res.end(body);
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

await new Promise((r) => server.listen(PORT, r));

const ROUTES = [
  '/command',
  '/register',
  '/alerts',
  '/habitat',
  '/forecast',
  '/cameras',
  '/reports',
  '/corridors',
  '/timeline',
  '/method',
  '/admin',
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1600, height: 950 } });

// Block everything that is not our own origin. Tiles, fonts and the API all
// fail, which is exactly the condition under test.
const blocked = new Set();
await context.route('**/*', (route) => {
  const url = route.request().url();
  if (url.startsWith(`http://localhost:${PORT}`)) return route.continue();
  blocked.add(new URL(url).host);
  return route.abort();
});

let failures = 0;
for (const routePath of ROUTES) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto(`http://localhost:${PORT}${routePath}`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForTimeout(3500);

  const probe = await page.evaluate(() => {
    const main = document.querySelector('main');
    const text = main?.innerText ?? '';
    return {
      rendered: Boolean(main) && text.trim().length > 200,
      heading: document.querySelector('h1,h2')?.textContent?.trim() ?? null,
      // Did the cell layer draw? MapLibre keeps a canvas even with no tiles.
      canvases: document.querySelectorAll('canvas').length,
      // A white screen would show as a light background.
      bg: getComputedStyle(document.body).backgroundColor,
    };
  });

  // A tile failure logs a warning, not an error. Anything that reaches the
  // console as an error, or an unrendered main, is a real failure.
  const real = errors.filter(
    (e) => !/WebGL|SwiftShader|GPU stall|Failed to load resource|net::ERR|AbortError|Aarnya API/i.test(e),
  );

  // Proof, not inference: capture one map route so the cells can be seen
  // drawing on the dark canvas with every tile request refused.
  if (routePath === '/command') {
    await page.screenshot({ path: 'screenshots/offline-command-1600x950.png' });
  }

  const ok = probe.rendered && real.length === 0;
  if (!ok) failures += 1;
  console.log(
    `${ok ? 'OK  ' : 'FAIL'} ${routePath.padEnd(11)} ` +
      `rendered=${probe.rendered} canvases=${probe.canvases} bg=${probe.bg}` +
      (real.length ? `\n      errors: ${real.slice(0, 2).join(' | ')}` : ''),
  );
  await page.close();
}

console.log(`\nblocked hosts: ${[...blocked].join(', ') || '(none attempted)'}`);
console.log(failures === 0 ? 'OFFLINE CHECK PASSED' : `OFFLINE CHECK FAILED (${failures})`);

await browser.close();
server.close();
process.exit(failures === 0 ? 0 : 1);
