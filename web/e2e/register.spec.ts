import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for /register.
 *
 * Per section 11 of the build brief, each test visits the route, asserts the
 * heading renders, drives one primary interaction and fails on any console
 * error. The config runs this file at 1920 / 1600 / 1366 / 1280.
 */

const ROW = '[data-testid=register-row]';

test.describe('/register', () => {
  test('renders the heading and the full register without console errors', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/register');

    await expect(page.getByRole('heading', { name: 'Risk register' })).toBeVisible();

    // The count beside the heading is the whole spine, unfiltered.
    await expect(page.getByText('685', { exact: true }).first()).toBeVisible();

    // Virtualised: a window of rows is mounted, never all 685 at once.
    const rows = page.locator(ROW);
    await expect(rows.first()).toBeVisible();
    const mounted = await rows.count();
    expect(mounted).toBeGreaterThan(10);
    expect(mounted).toBeLessThan(685);

    expect(realErrors(errors)).toEqual([]);
  });

  test('sorting a column reorders the table', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/register');
    await expect(page.locator(ROW).first()).toBeVisible();

    // Default sort is exposure descending, so the first row is the top cell.
    const firstByExposure = await page.locator(ROW).first().innerText();

    await page.getByRole('button', { name: /^Exposure/i }).click();
    await expect
      .poll(async () => page.locator(ROW).first().innerText())
      .not.toBe(firstByExposure);

    expect(realErrors(errors)).toEqual([]);
  });

  test('the tier filter narrows the register to the priority cells', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/register');
    await expect(page.locator(ROW).first()).toBeVisible();

    await page.getByRole('button', { name: /^Priority/i }).click();

    // 21 red cells, the figure validated in the pipeline baseline.
    await expect(page.getByText('21', { exact: true }).first()).toBeVisible();
    const tiers = await page
      .locator(`${ROW} >> text=PRIORITY`)
      .count();
    expect(tiers).toBeGreaterThan(0);

    expect(realErrors(errors)).toEqual([]);
  });

  test('search filters by locality and clears again', async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto('/register');
    await expect(page.locator(ROW).first()).toBeVisible();

    const before = await page.locator(ROW).count();
    await page.getByLabel('Search the register').fill('Aarey');
    await expect
      .poll(async () => page.locator(ROW).count())
      .toBeLessThan(before);

    await page.getByLabel('Clear search').click();
    await expect.poll(async () => page.locator(ROW).count()).toBe(before);

    expect(realErrors(errors)).toEqual([]);
  });

  test('clicking a row opens the detail drawer with the full profile', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/register');
    await page.locator(ROW).first().click();

    const drawer = page.getByTestId('cell-drawer');
    await expect(drawer).toBeVisible();

    // The attribute profile, the trigger block and the incident distance.
    await expect(drawer.getByText('Attribute profile')).toBeVisible();
    await expect(drawer.getByText('Escalation triggers')).toBeVisible();
    await expect(drawer.getByText('Nearest documented incident')).toBeVisible();
    await expect(drawer.getByTestId('draft-alert')).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('"Draft alert for this cell" carries the cell into the composer', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/register');
    await page.locator(ROW).first().click();

    const drawer = page.getByTestId('cell-drawer');
    const cellId = (await drawer.innerText()).match(/C\d{3}/)?.[0];
    expect(cellId).toBeTruthy();

    await drawer.getByTestId('draft-alert').click();
    // The composer normalises the query string, so assert on the parsed
    // params rather than on their order in the URL.
    await expect(page).toHaveURL(/\/alerts\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get('cell')).toBe(cellId);
    expect(params.get('tier')).toBeTruthy();

    await expect(page.getByRole('heading', { name: 'Alerting doctrine' })).toBeVisible();
    // And the cell really is pre-selected, not merely present in the URL.
    await expect(page.getByLabel('Cell for this alert')).toHaveValue(cellId!);

    expect(realErrors(errors)).toEqual([]);
  });

  test('the CSV export is a real server download link', async ({ page }) => {
    await page.goto('/register');
    const csv = page.getByRole('link', { name: /CSV/i });
    await expect(csv).toBeVisible();
    // Server-side export, not a client-built blob.
    await expect(csv).toHaveAttribute('href', /\/api\/cells\.csv/);
    // Bare `download`: the filename comes from the server's
    // Content-Disposition header, so the attribute is present but empty.
    await expect(csv).toHaveAttribute('download', '');
  });

  test('the page never scrolls horizontally', async ({ page }) => {
    await page.goto('/register');
    await expect(page.locator('[data-testid=register-row]').first()).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});
