import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for the analysis and reference screens:
 * /corridors, /timeline, /method and /admin.
 *
 * Each has one claim that must not drift, and the tests are built around
 * those rather than around the markup:
 *
 *   /corridors  may say "modelled low-resistance route", never "corridor".
 *   /timeline   must show both exposure figures and both out-of-grid events.
 *   /method     must state Live vs Pending per layer and the real thresholds.
 *   /admin      must never write to the shipped validation baseline.
 */

test.describe('/corridors', () => {
  test('states the claim and the non-claim together', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/corridors');

    const banner = page.getByTestId('corridors-status');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('What this says');
    await expect(banner).toContainText('What it does not say');
    await expect(banner).toContainText(/lowest-resistance route/i);
    await expect(banner).toContainText(/That leopards use this route/i);
    await expect(
      page.getByText('Modelled connectivity — not field-verified').first(),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('never calls the route a confirmed corridor', async ({ page }) => {
    await page.goto('/corridors');
    const body = (await page.locator('main').innerText()).toLowerCase();

    // The forbidden claim, in the forms it would plausibly take.
    expect(body).not.toContain('confirmed corridor');
    expect(body).not.toContain('known corridor');
    expect(body).not.toContain('leopard corridor');
    expect(body).not.toContain('verified corridor');
    // And the required one is present.
    expect(body).toContain('modelled');
    expect(body).toContain('not field-verified');
  });

  test('shows the resistance formula and the gap cells', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/corridors');

    await expect(page.getByText(/0\.45 × built-up/)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'The gap · cell by cell' }),
    ).toBeVisible();
    // The route runs through Ghodbunder, the documented pinch point.
    await expect(page.getByText('Ghodbunder').first()).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('declares the two barriers missing from the surface', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/corridors');

    await expect(
      page.getByText(/National Highway 48/).first(),
    ).toBeVisible();
    await expect(page.getByText(/Western Railway/).first()).toBeVisible();
    await expect(
      page.getByText(/crosses more freely than the real landscape/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('reports that the forests are not cleanly severed', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/corridors');

    await expect(
      page.getByText('The forests are not cleanly severed'),
    ).toBeVisible();
    await expect(page.getByText(/one connected block/).first()).toBeVisible();
    await expect(page.getByText(/2 separate blocks/)).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('/timeline', () => {
  test('carries the extent limitation verbatim', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/timeline');

    await expect(page.getByTestId('extent-limitation')).toContainText(
      'Grid buffer 2 km. Documented leopard movement up to 9 km. Two of four documented events fall outside the current extent.',
    );

    expect(realErrors(errors)).toEqual([]);
  });

  test('shows all four events, two of them out of grid', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/timeline');

    await expect(page.getByTestId('incident-card')).toHaveCount(4);
    for (const place of [
      'Gorai-Uttan',
      'Film City',
      'Aarey Milk Colony',
      'Vasai Fort',
    ]) {
      await expect(page.getByText(place, { exact: true })).toBeVisible();
    }

    // The two out-of-grid events are shown AS out-of-grid, with distances.
    const outOfGrid = page.getByTestId('out-of-grid');
    await expect(outOfGrid).toHaveCount(2);
    await expect(outOfGrid.first()).toContainText('6.32 km');
    await expect(outOfGrid.last()).toContainText('5.02 km');

    expect(realErrors(errors)).toEqual([]);
  });

  test('shows both exposure figures and claims no exact-cell alignment', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/timeline');

    // Every event carries both: the exact cell and the neighbourhood.
    // Scoped to the cards, because the explanation column names them too.
    const cards = page.getByTestId('incident-card');
    await expect(cards.getByText('Exact cell')).toHaveCount(4);
    await expect(cards.getByText('2 km neighbourhood')).toHaveCount(4);

    // The in-grid pair: low exact-cell, high neighbourhood, both on screen.
    // 8.8 appears twice (the card and the explanation that quotes it), which
    // is the point -- the low figure is not hidden -- so match the first.
    for (const figure of ['7.6', '52.1', '8.8', '59.5']) {
      await expect(
        cards.getByText(figure, { exact: true }).first(),
      ).toBeVisible();
    }

    await expect(page.getByText('What Aarnya does not claim')).toBeVisible();
    await expect(
      page.getByText(/the neighbourhood — not the exact cell — is the right unit/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('marks the RTI records as pending rather than inventing them', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/timeline');

    await expect(page.getByText('Attack records').first()).toBeVisible();
    await expect(page.getByText('Ex-gratia compensation records')).toBeVisible();
    await expect(page.getByText(/RTI application/).first()).toBeVisible();
    await expect(
      page.getByText(/more convincing and less\s+true/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('/method', () => {
  test('carries the problem statement and the five-stage loop', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/method');

    await expect(page.getByTestId('problem-statement')).toContainText(
      '54 adult leopards',
    );
    await expect(page.getByTestId('problem-statement')).toContainText(
      /detect habitat loss early and predict where human-wildlife encounters will shift next/i,
    );

    const loop = page.locator('section', { hasText: 'The loop' }).last();
    for (const stage of ['Collect', 'Predict', 'Confirm', 'Watch', 'Act']) {
      await expect(loop.getByText(stage, { exact: true })).toBeVisible();
    }
    // Confirm is the gate, and the loop closes.
    await expect(page.getByText('the gate')).toBeVisible();
    await expect(
      page.getByText(/Every confirmed event and every false alarm retrains the/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('labels every layer Live or Pending', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/method');

    await expect(page.getByText('7 live · 3 pending')).toBeVisible();
    await expect(page.getByText('Camera trap presence per cell')).toBeVisible();
    await expect(page.getByText('Citizen reports', { exact: true })).toBeVisible();
    // The model carries its own, different status.
    await expect(page.getByText('explanatory', { exact: true })).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('publishes the real thresholds with their percentile basis', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/method');

    await expect(page.getByText('≥ 72.91')).toBeVisible();
    await expect(page.getByText('97th')).toBeVisible();
    await expect(page.getByText('≥ 55.34')).toBeVisible();
    await expect(page.getByText('89th')).toBeVisible();
    await expect(page.getByText('≥ 27.28')).toBeVisible();
    await expect(page.getByText('71st')).toBeVisible();
    await expect(page.getByText('NDVI ≥ 0.05')).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('shows the cost position against the comparable system', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/method');

    await expect(page.getByText('₹7.24 crore')).toBeVisible();
    await expect(page.getByText(/₹40 lakh/)).toBeVisible();
    await expect(page.getByText('Estimate, not a quotation.', { exact: false })).toBeVisible();
    await expect(page.getByText('Copernicus Sentinel-2 L2A')).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('/admin', () => {
  test('states that tuning cannot overwrite the validation baseline', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/admin');

    await expect(page.getByTestId('admin-header')).toContainText(
      /Tuning never overwrites the shipped validation baseline/i,
    );
    await expect(page.getByText('Recompute writes')).toBeVisible();
    await expect(page.getByText('It never touches')).toBeVisible();
    await expect(page.getByText(/BASELINES in the source tree/)).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('refuses to tune or recompute without a named operator', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/admin');

    await page.getByTestId('operator-name').fill('');
    await expect(page.getByTestId('recompute-tiers')).toBeDisabled();
    await expect(page.getByTestId('save-thresholds')).toBeDisabled();
    await expect(
      page.getByText(/Every change is written to the audit trail against it/i),
    ).toBeVisible();

    await page.getByTestId('operator-name').fill('E2E Admin');
    await expect(page.getByTestId('recompute-tiers')).toBeEnabled();

    expect(realErrors(errors)).toEqual([]);
  });

  test('recomputing leaves the shipped baseline intact', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/admin');

    await page.getByTestId('operator-name').fill('E2E Admin');
    await page.getByTestId('recompute-tiers').click();

    const result = page.getByTestId('recompute-result');
    await expect(result).toBeVisible({ timeout: 20_000 });

    // The shipped column still reads 21 / 55 / 123 / 486.
    await expect(result).toContainText('21');
    await expect(result).toContainText('55');
    await expect(result).toContainText('123');
    await expect(result).toContainText('486');
    await expect(result).toContainText(
      /shipped baseline is the validation reference and was not/i,
    );

    expect(realErrors(errors)).toEqual([]);
  });

  test('lists recipient groups and the per-layer last sync', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/admin');

    await expect(
      page.getByRole('heading', { name: 'Alert recipients' }),
    ).toBeVisible();
    await expect(page.getByText('Primary Response Team')).toBeVisible();

    await expect(page.getByText('Last sync per layer')).toBeVisible();
    // Pending layers have never synced, and say so.
    await expect(page.getByText('never').first()).toBeVisible();
    await expect(
      page.getByText('python -m pipeline.ingest --validate'),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });
});

test.describe('layout', () => {
  for (const route of ['/corridors', '/timeline', '/method', '/admin']) {
    test(`${route} never scrolls horizontally`, async ({ page }) => {
      await page.goto(route);
      await expect(page.getByRole('heading').first()).toBeVisible();
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
    });
  }
});
