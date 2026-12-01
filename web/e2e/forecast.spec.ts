import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for /forecast.
 *
 * Most of these tests are honesty tests. The risk on this screen is not that
 * it breaks, it is that it reads as a trustworthy forecast when the model
 * fails spatial cross-validation. So the suite asserts that the disclaimers
 * are present and visible, that the failing number is shown next to the
 * flattering one, and that the word "forecast" never appears as a claim.
 */

test.describe('/forecast', () => {
  test('renders the driver model and declares what it is', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/forecast');

    await expect(
      page.getByRole('heading', { name: 'Driver diagnostic' }),
    ).toBeVisible();

    const banner = page.getByTestId('forecast-status');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('not yet predictive');
    await expect(banner).toContainText('needs multi-year panel');
    await expect(banner).toContainText(/does not predict where loss happens next/i);

    expect(realErrors(errors)).toEqual([]);
  });

  test('shows the failing spatial score beside the flattering random one', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/forecast');

    // Both arms of the cross-validation, on screen together.
    await expect(page.getByText('Random folds', { exact: true })).toBeVisible();
    await expect(page.getByText(/Spatial blocks/i).first()).toBeVisible();

    // The negative figure is rendered with a real minus sign.
    await expect(page.getByText(/^−0\.\d{2}$/).first()).toBeVisible();
    await expect(page.getByText('Worse than guessing the mean.')).toBeVisible();
    await expect(
      page.getByText(/held out a whole region, it fails/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the driver ranking is led by slope and explains the negative sign', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/forecast');

    // Slope is rank 1 by permutation importance.
    const first = page.locator('ul > li').first();
    await expect(first).toContainText('Terrain slope');

    // The counter-intuitive result is explained, not buried.
    await expect(
      page.getByText(/Why surrounding built-up has a negative sign/i),
    ).toBeVisible();
    await expect(page.getByText(/at the\s+frontier/i)).toBeVisible();

    // And the robust finding is called out on its own.
    await expect(
      page.getByRole('heading', { name: 'The one robust result' }),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('pending drivers are shown as pending, never as estimates', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/forecast');

    const limits = page.getByText('Two drivers are not in this model');
    await expect(limits).toBeVisible();
    await expect(page.getByText('Mining and quarrying')).toBeVisible();
    await expect(page.getByText('Roads and infrastructure')).toBeVisible();

    // At least one visible Pending badge on the screen.
    await expect(page.getByText('Pending', { exact: true }).first()).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the map layer is labelled as in-sample fit, not a forecast', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/forecast');

    await page.getByRole('button', { name: 'Model fit' }).click();
    await expect(
      page.getByRole('heading', { name: 'In-sample fit, per cell' }),
    ).toBeVisible();
    await expect(page.getByText('in-sample fitted NDVI loss · not a forecast')).toBeVisible();
    await expect(
      page.getByText(/not a cell predicted to lose forest/i),
    ).toBeVisible();
    // The no-data swatch: 4 cells have no outcome and no fitted value.
    await expect(page.getByText('no data', { exact: true })).toBeVisible();

    // And back again.
    await page.getByRole('button', { name: 'Validation' }).click();
    await expect(page.getByText('Random folds', { exact: true })).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the limitations panel states every caveat', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/forecast');

    await expect(page.getByText('One interval, not a time series')).toBeVisible();
    await expect(
      page.getByText('Spatial dependence is only partly removed'),
    ).toBeVisible();
    await expect(
      page.getByText('Collinear predictors, unstable coefficients'),
    ).toBeVisible();
    await expect(page.getByText('4 cells carry no outcome')).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the page never scrolls horizontally', async ({ page }) => {
    await page.goto('/forecast');
    await expect(page.getByTestId('forecast-status')).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});
