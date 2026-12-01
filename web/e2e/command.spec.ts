import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';

/**
 * E2E coverage for /command.
 *
 * Section 11 of the build brief: visit the route, assert the main content
 * renders, click the primary interaction, and fail on any console error. The
 * full suite across all ten routes follows once the remaining screens exist.
 */

/** Collect console errors so every test can assert the screen is clean. */
function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test.describe('/command', () => {
  test('renders the register and the KPI strip without console errors', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/command');

    // The KPI strip carries the measured figures from the register spine.
    await expect(page.getByText('Register cells', { exact: false })).toBeVisible();
    await expect(page.getByText('685', { exact: true }).first()).toBeVisible();

    // The three columns of section 7.
    await expect(
      page.getByRole('heading', { name: 'Register grid' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'The interface, plotted' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Where the squeeze is/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Escalation triggers' }),
    ).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('the map initialises and draws the cell layer', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/command');

    const map = page.getByTestId('cell-map');
    await expect(map).toBeVisible();
    // MapLibre replaces the placeholder once the style has loaded.
    await expect(page.getByText('Initialising map')).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(map.locator('canvas')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('selecting a ranked cell opens its detail card', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/command');

    // The primary interaction: pick the worst cell from the ranking.
    const firstRanked = page
      .getByRole('heading', { name: /Where the squeeze is/i })
      .locator('xpath=ancestor::section')
      .getByRole('button')
      .first();
    await expect(firstRanked).toBeVisible();
    const label = await firstRanked.textContent();
    const cellId = label?.match(/C\d{3}/)?.[0];
    expect(cellId).toBeTruthy();

    await firstRanked.click();

    // The detail card names the same cell and offers a way to dismiss it.
    const clear = page.getByRole('button', { name: 'Clear selection' });
    await expect(clear).toBeVisible();
    await expect(page.getByText('Exposure', { exact: true }).first()).toBeVisible();
    await clear.click();
    await expect(clear).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('switching the thematic layer recolours the map', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/command');

    for (const theme of ['Interface', 'Habitat', 'People', 'Forest', 'Tier']) {
      const button = page.getByRole('button', { name: theme, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    }

    expect(errors).toEqual([]);
  });

  test('pending feeds are labelled pending and never carry a count', async ({
    page,
  }) => {
    await page.goto('/command');

    const triggers = page
      .getByRole('heading', { name: 'Escalation triggers' })
      .locator('xpath=ancestor::section');

    // All three triggers are visible; two of them are pending.
    // `exact` matters: the doctrine paragraph below also mentions habitat loss.
    await expect(
      triggers.getByText('Habitat loss', { exact: true }),
    ).toBeVisible();
    await expect(
      triggers.getByText('Camera presence', { exact: true }),
    ).toBeVisible();
    await expect(
      triggers.getByText('Verified citizen reports', { exact: true }),
    ).toBeVisible();
    await expect(triggers.getByText('Pending', { exact: true })).toHaveCount(2);

    // The honest headline: escalation is held because 1 of 3 is live.
    await expect(
      triggers.getByText(/Escalation held · 1 of 3 triggers live/i),
    ).toBeVisible();
  });

  test('the grid extent limitation is stated verbatim', async ({ page }) => {
    await page.goto('/command');
    await expect(
      page.getByText(
        'Grid buffer 2 km. Documented leopard movement up to 9 km. Two of four documented events fall outside the current extent.',
      ),
    ).toBeVisible();
  });

  test('no horizontal scrolling at any supported width', async ({ page }) => {
    await page.goto('/command');
    await page.waitForTimeout(1500);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});

test.describe('navigation', () => {
  test('every route in the navigation renders without a console error', async ({
    page,
  }) => {
    // This replaces the old "an unbuilt route says so" test, which retired
    // with the build-status placeholder once all eleven routes were built.
    const errors = watchConsole(page);
    for (const path of [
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
    ]) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await expect(page.getByRole('heading').first()).toBeVisible();
    }
    expect(errors.filter((e) => !/WebGL|SwiftShader|GPU stall/i.test(e))).toEqual(
      [],
    );
  });

  test('an unknown route redirects to the Command Centre', async ({ page }) => {
    await page.goto('/nonsense');
    await expect(page).toHaveURL(/\/command$/);
  });
});
