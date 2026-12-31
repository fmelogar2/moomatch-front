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
    await page.locator('input[name="lactationNumber"]').fill('50');
    await page.getByRole('button', { name: 'Save Cow' }).click();

    await expect(page.getByRole('alert')).toHaveText(
      'Lactation Number must be between 1 and 20 (you entered 50).',
    );
    const sent = await page.evaluate(() =>
      (window as unknown as { __manualIntakes: () => Promise<unknown[]> }).__manualIntakes(),
    );
    expect(sent).toHaveLength(0);
  });

  test('takes the somatic cell count as the farm records it and sends the score', async ({ adminPage: page }) => {
    await page.locator('#cow-id').fill('CO 2001');
    await page.getByRole('button', { name: 'Production' }).click();
    await page.getByTestId('somatic-cell-count').fill('125.000');
    await expect(page.getByTestId('scs-preview')).toHaveText('Equals SCS 3.32');
    await page.getByRole('button', { name: 'Save Cow' }).click();

    await expect(page.getByRole('status')).toContainText('Cow CO 2001 saved');
    const sent = (await page.evaluate(() =>
      (window as unknown as { __manualIntakes: () => Promise<unknown[]> }).__manualIntakes(),
    )) as { cow: { production: Record<string, unknown> } }[];
    expect(sent[0].cow.production['somaticCellScore']).toBe(3.32);
  });

  test('rejects a somatic cell count that is not a count', async ({ adminPage: page }) => {
    await page.locator('#cow-id').fill('CO 2001');
    await page.getByRole('button', { name: 'Production' }).click();
    await page.getByTestId('somatic-cell-count').fill('125');
    await page.getByRole('button', { name: 'Save Cow' }).click();

    await expect(page.getByRole('alert')).toHaveText(
      'Somatic Cell Count (cells/mL) must be between 1,000 and 10,000,000 (you entered 125).',
    );
  });

  test('shows the breed ideal and average from the reference data', async ({ adminPage: page }) => {
    const stature = page.locator('app-trait-slider').filter({ has: page.locator('[data-trait="STATURE"]') });
    await expect(stature.getByTestId('ideal-caption')).toHaveText('Ideal 7 · breed avg 6.9');
    await expect(stature.locator('.sweet-spot')).toBeVisible();
    await expect(stature.getByTestId('breed-average')).toBeVisible();
    await expect(stature.locator('> div')).toHaveAttribute(
      'title',
      'Ideal: Brazilian Holsteins longevity study. Average: Lactanet April 2026.',
    );
    const rump = page.locator('app-trait-slider').filter({ has: page.locator('[data-trait="RUMP_ANGLE"]') });
    await expect(rump.getByTestId('ideal-caption')).toHaveText('Ideal 5–7 · breed avg 4.6');
    // A trait with no reference data gets no band.
    const width = page.locator('app-trait-slider').filter({ has: page.locator('[data-trait="CHEST_WIDTH"]') });
    await expect(width.locator('.sweet-spot')).toHaveCount(0);
  });

  test('clearing the form keeps the herd and objective', async ({ adminPage: page }) => {
    await page.locator('#cow-id').fill('CO 3001');
    await page.locator('#sire').fill('HO840003283437601');
    await page.getByRole('button', { name: 'Production' }).click();
    await page.getByTestId('somatic-cell-count').fill('125.000');
    const herd = await page.locator('#herd').inputValue();

    // Cancelling keeps everything.
    await page.getByRole('button', { name: 'Clear Form' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('#cow-id')).toHaveValue('CO 3001');

    await page.getByRole('button', { name: 'Clear Form' }).click();
    await expect(page.getByRole('dialog')).toContainText('Clear the form?');
    // Wide enough to read (a theme spacing token once squeezed it to a few pixels).
    expect((await page.getByRole('dialog').boundingBox())!.width).toBeGreaterThan(300);
    await page.getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click();

    await expect(page.locator('#cow-id')).toHaveValue('');
    await expect(page.locator('#sire')).toHaveValue('');
    await expect(page.locator('#herd')).toHaveValue(herd);
    await page.getByRole('button', { name: 'Production' }).click();
    await expect(page.getByTestId('somatic-cell-count')).toHaveValue('');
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
