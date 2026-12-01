import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for /habitat.
 *
 * The screen's claim is that the one live trigger is reproducible, so the
 * tests check that the method is spelled out, that the published figures are
 * the measured ones, and above all that the four unmeasured cells are
 * presented as unmeasured rather than as zero.
 */

test.describe('/habitat', () => {
  test('renders the feed with its live badge and measured figures', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    await expect(
      page.getByRole('heading', { name: 'Habitat change' }),
    ).toBeVisible();
    await expect(page.getByText('Live', { exact: true }).first()).toBeVisible();

    // The verified figures from the pipeline baseline.
    await expect(page.getByText('681', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('0.0027', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('0.1297', { exact: true }).first()).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('walks through all six processing steps in order', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    for (const step of [
      'Cloud mask',
      'Median composite',
      'NDVI',
      'Mask to prior vegetation',
      'Clip to protected areas plus buffer',
      'Average into cells',
    ]) {
      await expect(page.getByText(step, { exact: true }).first()).toBeVisible();
    }
    // Step 3's formula, so the method is checkable rather than just named.
    await expect(page.getByText(/\(NIR - Red\) \/ \(NIR \+ Red\)/)).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the histogram shows the whole distribution, not only the tail', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    await expect(
      page.getByRole('heading', { name: 'Distribution of measured change' }),
    ).toBeVisible();
    // Gain is in the legend: most of the grid did not lose vegetation.
    await expect(page.getByText('NDVI gain')).toBeVisible();
    await expect(page.getByText(/loss ≥ 0\.05 — fires/)).toBeVisible();
    await expect(page.getByText(/Habitat loss here is a tail, not a trend/i)).toBeVisible();

    // The chart really rendered bars, not an empty container.
    await expect(page.locator('.recharts-bar-rectangle').first()).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the trigger count agrees everywhere on the screen', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    // 51 is the validated figure. It appears in the KPI strip and under the
    // histogram, and the two must not disagree -- summing histogram bins
    // would undercount the bin straddling the threshold.
    const count = page.getByText('51', { exact: true });
    await expect(count.first()).toBeVisible();
    expect(await count.count()).toBeGreaterThanOrEqual(2);

    expect(realErrors(errors)).toEqual([]);
  });

  test('ranks the greatest measured loss and selects a cell', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    await expect(
      page.getByRole('heading', { name: /Greatest measured loss/i }),
    ).toBeVisible();
    await expect(
      page.getByText(/Ranked by measured NDVI loss, not by exposure/i),
    ).toBeVisible();

    // Top row is the maximum-loss cell.
    const top = page.getByRole('button', { name: /C546/ }).first();
    await expect(top).toContainText('0.1297');
    await top.click();

    // Selecting it names it on the map panel header.
    await expect(
      page.locator('header').filter({ hasText: 'Loss-only layer' }),
    ).toContainText('C546');

    expect(realErrors(errors)).toEqual([]);
  });

  test('the four unmeasured cells are shown as null, never as zero', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    await expect(
      page.getByRole('heading', { name: '4 cells have no measurement' }),
    ).toBeVisible();

    // Each of the four, with the evidence for why.
    for (const id of ['C041', 'C060', 'C200', 'C325']) {
      await expect(page.getByText(id, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('open water').first()).toBeVisible();
    await expect(page.getByText('built over').first()).toBeVisible();

    // The rule itself, stated.
    await expect(
      page.getByText(/never as 0\./, { exact: false }),
    ).toBeVisible();
    await expect(
      page.getByText(/would assert “measured, and no habitat loss here”/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the loss-only layer distinguishes "no loss" from "no data"', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/habitat');

    await expect(
      page.getByRole('heading', { name: 'Loss-only layer' }),
    ).toBeVisible();
    // Two different states, two different swatches. "no data" also appears in
    // the trigger wording below, so scope the legend assertion to the map.
    const legend = page.locator('section', { hasText: 'Loss-only layer' }).last();
    await expect(legend.getByText('no loss', { exact: true })).toBeVisible();
    await expect(legend.getByText('no data', { exact: true })).toBeVisible();
    await expect(
      page.getByText(/They are different states and are coloured differently/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the page never scrolls horizontally', async ({ page }) => {
    await page.goto('/habitat');
    await expect(
      page.getByRole('heading', { name: 'Habitat change' }),
    ).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});
