import { expect, test } from './support/fixtures';

test.describe('Cow list and record', () => {
  test('lists the herd cows with the ancestors on file and opens a record', async ({ adminPage: page }) => {
    await page.goto('/cows');

    const table = page.getByTestId('cow-table');
    await expect(table.getByRole('row')).toHaveCount(4);
    const first = table.getByRole('row').filter({ hasText: 'CO 1001' });
    await expect(first).toContainText('Sire');
    await expect(table.getByRole('row').filter({ hasText: 'CO 1002' })).toContainText('No pedigree');

    await page.getByLabel('Search by ID or name').fill('luna');
    await expect(table.getByRole('row')).toHaveCount(2);
    await page.getByLabel('Search by ID or name').fill('');

    await first.getByRole('link', { name: 'CO 1001' }).click();
    await expect(page).toHaveURL(/\/cows\/cow-1$/);
    await expect(page.getByRole('heading', { name: 'Cow CO 1001', level: 1 })).toBeVisible();
  });

  test('shows the saved values and saves an added ancestor', async ({ adminPage: page }) => {
    await page.goto('/cows/cow-1');

    await expect(page.locator('#cow-id')).toHaveValue('CO 1001');
    await expect(page.locator('#herd')).toBeDisabled();
    await expect(page.locator('#sire')).toHaveValue('HO840003258825379');
    await expect(page.getByTestId('sire-match')).toHaveText('HO840003258825379 · RIPCORD');
    await page.getByRole('button', { name: 'Production' }).click();
    await expect(page.getByTestId('somatic-cell-count')).toHaveValue('125,000');
    await page.getByRole('button', { name: 'Health Events' }).click();
    await expect(page.getByTestId('health-on-file')).toContainText('2026-11-02');

    await page.locator('#paternal-grandsire').fill('151HO03379');
    await expect(page.getByTestId('paternal-grandsire-match')).toHaveText('Bull not identified in catalog');
    await page.locator('#paternal-grandsire').fill('');
    await page.locator('#maternal-grandsire').fill('744ho17043');
    await expect(page.getByTestId('maternal-grandsire-match')).toHaveText('HO840003260842983 · MR TATOO FLASH-ET');
    await page.getByRole('button', { name: 'Save Changes' }).click();

    await expect(page.getByRole('status')).toContainText('Changes to CO 1001 saved');
    const sent = (await page.evaluate(() =>
      (window as unknown as { __cowUpdates: () => Promise<unknown[]> }).__cowUpdates(),
    )) as { cow: Record<string, unknown>; healthEvents: unknown[] }[];
    expect(sent).toHaveLength(1);
    expect(sent[0].cow['pedigree']).toEqual({
      sireRegistryId: 'HO840003258825379',
      damRegistryId: null,
      paternalGrandsireRegistryId: null,
      maternalGrandsireRegistryId: '744HO17043',
    });
    // Saved traits go back (the server keeps only changes); the untouched count keeps the exact score.
    expect(sent[0].cow['linearClassifications']).toEqual({ STATURE: 6, UDDER_DEPTH: 8 });
    expect((sent[0].cow['production'] as Record<string, unknown>)['somaticCellScore']).toBe(3.32);
    expect(sent[0].cow['reproductiveStatus']).toEqual({ status: 'FRESH', lastCalvingDate: '2026-09-15', daysOpen: null });
    expect(sent[0].healthEvents).toEqual([]);
  });

  test('shows the conflict when the new identifier belongs to another cow', async ({ adminPage: page }) => {
    await page.goto('/cows/cow-1');
    await expect(page.locator('#cow-id')).toHaveValue('CO 1001');
    await page.locator('#cow-id').fill('CO 1002');
    await page.getByRole('button', { name: 'Save Changes' }).click();

    await expect(page.getByRole('alert')).toHaveText('That herd already has a cow with that ID.');
  });
});
