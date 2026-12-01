import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for /reports.
 *
 * The mechanism is live, so this suite drives it: place a pin, submit a
 * report, see it arrive unverified, verify it, and confirm the asymmetry rule
 * is stated and enforced throughout.
 *
 * Tests that write run serially, because they share one database.
 */

test.describe('/reports', () => {
  test('leads with the pending banner and the asymmetry rule', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/reports');

    const banner = page.getByTestId('reports-pending');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('feed');
    await expect(banner).toContainText(/Only volunteer-verified reports/i);
    await expect(banner.getByText('Pending', { exact: true })).toBeVisible();

    await expect(
      page.getByText(/Only volunteer-verified reports may count toward/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('offers all five report types and refuses to submit without a pin', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/reports');

    for (const kind of [
      'Sighting',
      'Pugmark',
      'Livestock kill',
      'Pet kill',
      'Scat',
    ]) {
      await expect(page.getByRole('button', { name: kind })).toBeVisible();
    }

    // No location: the submit control is inert and says why.
    await expect(page.getByTestId('submit-report')).toBeDisabled();
    await expect(page.getByTestId('pin-coords')).toHaveText('no location set');
    await expect(page.getByText(/A location is required/i)).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the form states that a report cannot arrive pre-verified', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/reports');

    await expect(
      page.getByText(/Every report arrives\s+unverified/i),
    ).toBeVisible();
    await expect(
      page.getByText(/rejects any attempt to submit something\s+pre-verified/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the WhatsApp intake is a real deep link', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/reports');

    const link = page.getByTestId('wa-intake');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/);
    await expect(
      page.getByText(/equally unverified until a volunteer judges it/i),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test.describe.serial('intake and verification', () => {
    test('placing a pin enables submission and files an unverified report', async ({
      page,
    }) => {
      const errors = watchConsole(page);
      await page.goto('/reports');

      await page.getByRole('button', { name: 'Pugmark' }).click();
      await page.getByTestId('pick-pin').click();
      await expect(page.getByText(/Click anywhere on the map/i)).toBeVisible();

      // Click the centre of the map canvas.
      const canvas = page.locator('.maplibregl-canvas').first();
      await expect(canvas).toBeVisible();
      await canvas.click({ position: { x: 160, y: 200 } });

      await expect(page.getByTestId('pin-coords')).toContainText('°N');
      await expect(page.getByTestId('submit-report')).toBeEnabled();

      await page.getByLabel('Nearest locality').fill('E2E Test Locality');
      await page.getByLabel('Description').fill('Automated test report.');
      await page.getByTestId('submit-report').click();

      const receipt = page.getByTestId('report-receipt');
      await expect(receipt).toBeVisible({ timeout: 15_000 });
      await expect(receipt).toContainText('unverified');
      await expect(receipt).toContainText(/cannot contribute to an escalation/i);

      expect(realErrors(errors)).toEqual([]);
    });

    test('a volunteer must be named, and verifying makes it count', async ({
      page,
    }) => {
      const errors = watchConsole(page);
      await page.goto('/reports');

      const row = page.getByTestId('queue-row').first();
      await expect(row).toBeVisible({ timeout: 15_000 });

      // Attributable verification: inert until a name is entered.
      const verify = row.getByTestId('verify-report');
      await expect(verify).toBeDisabled();
      await expect(
        page.getByText(/an\s+anonymous verification is not a verification/i),
      ).toBeVisible();

      await page.getByTestId('volunteer-name').fill('E2E Volunteer');
      await expect(verify).toBeEnabled();
      await verify.click();

      // It leaves the open queue, and the verified count rises.
      await expect
        .poll(async () => page.getByTestId('queue-row').count(), {
          timeout: 15_000,
        })
        .toBe(0);

      // Switching to "All" shows it, attributed to the volunteer who judged it.
      await page.getByRole('button', { name: 'All' }).click();
      const judged = page.getByTestId('queue-row').first();
      await expect(judged).toContainText('verified');
      await expect(judged).toContainText('E2E Volunteer');

      expect(realErrors(errors)).toEqual([]);
    });
  });

  test('the page never scrolls horizontally', async ({ page }) => {
    await page.goto('/reports');
    await expect(page.getByTestId('reports-pending')).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});
