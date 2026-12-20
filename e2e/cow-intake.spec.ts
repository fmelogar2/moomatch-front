import { expect, test } from './support/fixtures';

test.describe('Manual cow intake', () => {
  test.beforeEach(async ({ adminPage: page }) => {
    await page.getByRole('link', { name: 'Cow Intake' }).click();
    await expect(page.getByRole('heading', { name: 'Manual Cow Intake' })).toBeVisible();
  });

  test('walks every tab and saves, landing on the recommendation for the new cow', async ({
    adminPage: page,
  }) => {
    await page.locator('#cow-id').fill('CO 777');
    await page.locator('#registration-name').fill('Luna');
    await page.locator('#dob').fill('2021-03-15');
    await page.locator('#objective-selector').selectOption('FERTILITY');

    await page.getByRole('button', { name: 'Production' }).click();
    await expect(page.getByRole('heading', { name: 'Production Record' })).toBeVisible();
    await page.locator('input[name="milkYieldKg"]').fill('32.5');

    await page.getByRole('button', { name: 'Reproductive Status', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Reproductive Status', level: 2 }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Health Events', exact: true }).click();
    await expect(page.getByText('No health events recorded yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Add Event' }).click();
    await expect(page.getByText('No health events recorded yet.')).toHaveCount(0);

    await page.getByRole('button', { name: 'Save & Analyze' }).click();

    await expect(page).toHaveURL(/\/recommendations\/cow-\d+$/);
    await expect(page.getByRole('heading', { name: /Mating Recommendation/ })).toBeVisible();
  });

  test('discarding the draft goes back to herd management', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Discard Draft' }).click();

    await expect(page).toHaveURL(/\/herds$/);
  });

  test('links to the bulk file import', async ({ adminPage: page }) => {
    await page.getByRole('link', { name: 'Import from File' }).click();

    await expect(page).toHaveURL(/\/cows\/import$/);
    await expect(page.getByRole('heading', { name: 'Bulk Cow Import', level: 1 })).toBeVisible();
  });
});
