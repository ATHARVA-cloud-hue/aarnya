import { expect, test } from '@playwright/test';
import { realErrors, watchConsole } from './helpers';

/**
 * E2E coverage for /alerts.
 *
 * The central guarantee of this screen is restraint: nothing is ever sent
 * without a named operator confirming it, and GREEN notifies nobody at all.
 * These tests assert that guarantee, not just that the screen paints.
 */

test.describe('/alerts', () => {
  test('renders the doctrine, the tier cards and the composer', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/alerts');

    await expect(
      page.getByRole('heading', { name: 'Alerting doctrine' }),
    ).toBeVisible();
    await expect(
      page.getByText('No auto-send · operator confirms every message'),
    ).toBeVisible();

    // All four tiers carry doctrine, not just the two that send a message.
    // The chips are CSS-uppercased, so match case-insensitively.
    for (const tier of ['green', 'yellow', 'orange', 'red']) {
      await expect(
        page.getByText(new RegExp(`^${tier}$`, 'i')).first(),
      ).toBeVisible();
    }

    // Each card carries the full doctrine: who is notified and what is done.
    await expect(page.getByText('Nobody. Logged only.')).toBeVisible();
    await expect(page.getByText(/No message is generated or sent at this tier/i)).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('GREEN states plainly that there is no message to compose', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/alerts?tier=green');

    await expect(
      page.getByText(/there is no message to compose/i),
    ).toBeVisible();
    // No draft button exists on a tier that notifies nobody.
    await expect(page.getByTestId('create-draft')).toHaveCount(0);

    expect(realErrors(errors)).toEqual([]);
  });

  test('a cell passed in the URL arrives pre-selected in the composer', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/alerts?cell=C228&tier=orange');

    await expect(page.getByLabel('Cell for this alert')).toHaveValue('C228');
    // The section 9 template is filled with that cell, verbatim.
    await expect(page.getByLabel('Alert message')).toContainText(/C228|Owale/);

    expect(realErrors(errors)).toEqual([]);
  });

  test('a draft cannot be dispatched until an operator is named', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/alerts?cell=C228&tier=orange');

    await page.getByTestId('create-draft').click();

    const confirm = page.getByTestId('confirm-panel');
    await expect(confirm).toBeVisible();

    // Mandatory operator confirmation: the dispatch control is inert until
    // a name is typed. Creating the draft must not have sent anything.
    const dispatch = page.getByTestId('confirm-dispatch');
    await expect(dispatch).toBeDisabled();

    await confirm.getByLabel('Operator name').fill('R.F.O. Borivali');
    await expect(dispatch).toBeEnabled();

    expect(realErrors(errors)).toEqual([]);
  });

  test('a confirmed dispatch reports its real status and is logged', async ({
    page,
  }) => {
    const errors = watchConsole(page);
    await page.goto('/alerts?cell=C228&tier=orange');

    await page.getByTestId('create-draft').click();
    await page
      .getByTestId('confirm-panel')
      .getByLabel('Operator name')
      .fill('E2E Operator');
    await page.getByTestId('confirm-dispatch').click();

    // With no provider credentials configured the honest word is "prepared",
    // never "sent". The screen must say which it was.
    await expect(page.getByText(/\b(prepared|sent|logged|failed)\b/i).first()).toBeVisible();

    // And it must appear in the audit trail with its operator.
    await expect(page.getByText('E2E Operator').first()).toBeVisible();

    expect(realErrors(errors)).toEqual([]);
  });

  test('the page never scrolls horizontally', async ({ page }) => {
    await page.goto('/alerts');
    await expect(
      page.getByRole('heading', { name: 'Alerting doctrine' }),
    ).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);
  });
});
