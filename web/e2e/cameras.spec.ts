import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for /cameras.
 *
 * This screen has no live data at all, so almost every test here is a check
 * that it says so. The one thing that is real — the upload and inference
 * endpoint — is tested for the opposite property: that it returns an honest
 * "no model looked at this" rather than a fabricated detection.
 */

test.describe('/cameras', () => {
  test('leads with the pending banner and names the blocker', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/cameras');

    const banner = page.getByTestId('cameras-pending');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('This feed is not live');
    await expect(banner).toContainText('data-sharing agreement');
    await expect(banner).toContainText('WCS-India');
    await expect(banner).toContainText('not published anywhere');
    await expect(banner.getByText('Pending', { exact: true })).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('shows the funnel and labels it a projection, not a measurement', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/cameras');

    await expect(
      page.getByRole('heading', { name: 'Detection funnel' }),
    ).toBeVisible();
    await expect(page.getByText('47,000').first()).toBeVisible();
    await expect(page.getByText('900', { exact: true })).toBeVisible();
    await expect(page.getByText('120', { exact: true }).first()).toBeVisible();

    // The honesty label, and the zero that is not an estimate.
    await expect(page.getByText(/Not measurements\./)).toBeVisible();
    await expect(page.getByText('Escalated cells')).toBeVisible();
    await expect(
      page.getByText(/With no camera deployed, this is zero — not\s+estimated/),
    ).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('specifies the edge hardware and the privacy guarantee', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/cameras');

    for (const part of [
      'PIR motion sensor',
      'IR camera',
      'Raspberry Pi 4 / Jetson Nano',
      'LoRaWAN radio',
      'Solar panel + battery',
      'Rosette re-identification',
    ]) {
      await expect(page.getByText(part, { exact: true })).toBeVisible();
    }

    await expect(
      page.getByText('No footage of people leaves the pole'),
    ).toBeVisible();
    await expect(page.getByText('Why no SIM card')).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('states that MegaDetector is not running here, and why', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/cameras');

    await expect(
      page.getByRole('heading', { name: 'MegaDetector v5' }),
    ).toBeVisible();
    await expect(page.getByText('Microsoft AI for Good Lab')).toBeVisible();

    // The blocker, named precisely rather than hand-waved.
    await expect(
      page.getByText('Detection is not running on this machine'),
    ).toBeVisible();
    await expect(page.getByText(/Windows Application Control/)).toBeVisible();
    await expect(page.getByText(/NETRA_MEGADETECTOR/)).toBeVisible();
    await expect(page.getByText('not running').first()).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the upload endpoint returns an honest non-detection', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/cameras');

    // A 1x1 PNG, built in the page so the test needs no fixture file.
    await page.setInputFiles('[data-testid=frame-input]', {
      name: 'frame.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
    });

    const result = page.getByTestId('frame-result');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(result).toContainText('not_run');
    await expect(result).toContainText('0 detections');
    await expect(result).toContainText(/No model looked at this frame/i);
    // The distinction that matters.
    await expect(result).toContainText(/not the same as an empty frame/i);

    expect(realErrors(errors)).toEqual([]);
  });

  test('proposes station siting from the live register', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/cameras');

    await expect(
      page.getByRole('heading', { name: 'Proposed station siting' }),
    ).toBeVisible();
    await expect(page.getByText('None is deployed.')).toBeVisible();
    // Twelve proposed sites, each tied to a real cell id.
    await expect(page.getByText('CT-01', { exact: true })).toBeVisible();
    await expect(page.getByText('CT-08', { exact: true })).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the page never scrolls horizontally', async ({ page }) => {
    await page.goto('/cameras');
    await expect(page.getByTestId('cameras-pending')).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});
