import { expect, test } from './support/fixtures';

test.describe('Manual cow intake', () => {
  test.beforeEach(async ({ adminPage: page }) => {
    await page.getByRole('link', { name: 'Cow Intake' }).click();
    await expect(page.getByRole('heading', { name: 'Manual Cow Intake' })).toBeVisible();
  });

  test('walks every tab and saves the cow to the selected herd', async ({ adminPage: page }) => {
    await expect(page.locator('#herd')).toHaveValue('herd-1');
    await page.locator('#cow-id').fill('CO 777');
    await page.locator('#registration-name').fill('Luna');
    await page.locator('#dob').fill('2021-03-15');
    await page.locator('#objective-selector').selectOption('FERTILITY');
    await page.locator('#sire').fill(' ho840003283437601 ');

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

    await page.getByRole('button', { name: 'Save Cow' }).click();
    await expect(page.getByRole('alert')).toHaveText('Each health event needs a date.');

    await page.locator('input[type="date"]').last().fill('2026-11-02');
    await page.getByRole('button', { name: 'Save Cow' }).click();

    await expect(page.getByRole('status')).toContainText('Cow CO 777 saved');
    await expect(page.locator('#cow-id')).toHaveValue('');
    const sent = (await page.evaluate(() =>
      (window as unknown as { __manualIntakes: () => Promise<unknown[]> }).__manualIntakes(),
    )) as { herdId: string; cow: Record<string, unknown>; healthEvents: unknown[] }[];
    expect(sent).toHaveLength(1);
    expect(sent[0].herdId).toBe('herd-1');
    expect(sent[0].cow).toMatchObject({ identifier: 'CO 777', objective: 'FERTILITY', linearClassifications: {} });
    expect(sent[0].cow['pedigree']).toEqual({
      sireRegistryId: 'HO840003283437601',
      damRegistryId: null,
      paternalGrandsireRegistryId: null,
      maternalGrandsireRegistryId: null,
    });
    expect(sent[0].healthEvents).toEqual([{ eventType: 'MASTITIS', severity: 'MILD', occurredAt: '2026-11-02' }]);
  });

  test('shows the conflict when the herd already has the cow ID', async ({ adminPage: page }) => {
    await page.locator('#cow-id').fill('DUPLICADA');
    await page.getByRole('button', { name: 'Save Cow' }).click();

    await expect(page.getByRole('alert')).toHaveText('That herd already has a cow with that ID.');
    await expect(page.locator('#cow-id')).toHaveValue('DUPLICADA');
  });

  test('names the production field that is out of range instead of sending it', async ({ adminPage: page }) => {
    await page.locator('#cow-id').fill('CO 2001');
    await page.getByRole('button', { name: 'Production' }).click();
    await page.locator('input[name="somaticCellScore"]').fill('100');
    await page.getByRole('button', { name: 'Save Cow' }).click();

    await expect(page.getByRole('alert')).toHaveText(
      'Somatic Cell Score must be between 0 and 10 (you entered 100).',
    );
    const sent = await page.evaluate(() =>
      (window as unknown as { __manualIntakes: () => Promise<unknown[]> }).__manualIntakes(),
    );
    expect(sent).toHaveLength(0);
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

  test('shows trait names and scale labels in the active language', async ({ adminPage: page }) => {
    const stature = page.locator('[data-trait="STATURE"]');
    await expect(stature).toHaveText('Stature');
    await expect(page.getByText('Fore Udder Attachment')).toBeVisible();

    await page.getByRole('button', { name: /^ES$/ }).click();

    await expect(stature).toHaveText('Estatura');
    await expect(page.getByText('Inserción de ubre anterior')).toBeVisible();
    await expect(page.getByText('Bajo el corvejón')).toBeVisible();
  });
});
