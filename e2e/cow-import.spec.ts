import { readFile } from 'node:fs/promises';
import { readSheet } from 'read-excel-file/node';
import writeXlsxFile from 'write-excel-file/node';
import { expect, test } from './support/fixtures';

const HEADER =
  'identifier,registration_name,date_of_birth,objective,STATURE,fat_percent,reproductive_status';

function csvFile(name: string, text: string) {
  return { name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf-8') };
}

test.describe('Bulk cow import', () => {
  test.beforeEach(async ({ adminPage: page }) => {
    await page.goto('/cows/import');
    await expect(page.getByRole('heading', { name: 'Bulk Cow Import', level: 1 })).toBeVisible();
  });

  test('imports every row of a clean CSV', async ({ adminPage: page }) => {
    await page
      .locator('#cow-import-file')
      .setInputFiles(
        csvFile(
          'herd.csv',
          `${HEADER}\nCO 1,Luna,2021-03-15,TPI,6,3.8,PREGNANT\nCO 2,Estrella,15/04/2020,MILK,7,4.1,OPEN\n`,
        ),
      );

    const summary = page.getByTestId('import-summary');
    await expect(summary).toContainText('2 rows');
    await expect(summary).toContainText('2 valid');
    await expect(summary).toContainText('0 with errors');

    // The only active herd is chosen for you, and the button says where the cows go.
    await expect(page.getByLabel('Herd', { exact: true })).toHaveValue('herd-1');
    await page.getByRole('button', { name: 'Import 2 Valid Cows to Main Herd' }).click();

    await expect(page.getByRole('status')).toContainText('2 cows imported');
    await page.getByRole('link', { name: 'Go to Herds' }).click();
    await expect(page).toHaveURL(/\/herds$/);
  });

  test('shows each bull ancestor with what the catalog says of it', async ({ adminPage: page }) => {
    await page
      .locator('#cow-import-file')
      .setInputFiles(
        csvFile('pedigree.csv', 'identifier,sire_registry_id,maternal_grandsire_registry_id\nCO 1006,151HO03379,744HO17043\n'),
      );

    const pedigree = page.getByTestId('row-pedigree');
    await expect(pedigree).toContainText('Sire: 151HO03379');
    await expect(pedigree).toContainText('Bull not identified in catalog');
    await expect(pedigree).toContainText('Maternal grandsire: 744HO17043');
    await expect(pedigree).toContainText('HO840003260842983 · MR TATOO FLASH-ET');
  });

  test('sends the chosen herd and reports cows it already has', async ({ adminPage: page }) => {
    await page.route('**/api/herds', (route) =>
      route.fulfill({
        json: [
          { id: 'herd-a', name: 'North', status: 'ACTIVE' },
          { id: 'herd-b', name: 'South', status: 'ACTIVE' },
        ],
      }),
    );
    let body: { herdId: string; cows: Record<string, unknown>[] } | undefined;
    await page.route('**/api/cows/bulk', (route) => {
      body = route.request().postDataJSON();
      return route.fulfill({
        json: { created: [{ identifier: 'CO 2', cowId: 'c2' }], duplicates: ['CO 1'] },
      });
    });
    await page.reload();
    await page
      .locator('#cow-import-file')
      .setInputFiles(csvFile('herd.csv', 'identifier,fat_percent\nCO 1,3.8\nCO 2,\n'));

    const importButton = page.getByRole('button', { name: 'Import 2 Valid Cows' });
    await expect(importButton).toBeDisabled();
    await expect(page.getByTestId('herd-required')).toBeVisible();
    await page.getByLabel('Herd', { exact: true }).selectOption({ label: 'South' });
    await expect(importButton).toHaveText('Import 2 Valid Cows to South');
    await importButton.click();

    await expect(page.getByRole('status')).toContainText('1 cows imported');
    await expect(page.getByRole('status')).toContainText(
      'already in the herd and were skipped: CO 1',
    );
    expect(body?.herdId).toBe('herd-b');
    expect(body?.cows[0]).toMatchObject({ identifier: 'CO 1', production: { fatPercent: 3.8 } });
  });

  test('keeps the file on screen when saving fails', async ({ adminPage: page }) => {
    await page.route('**/api/cows/bulk', (route) => route.fulfill({ status: 500, json: {} }));
    await page.locator('#cow-import-file').setInputFiles(csvFile('herd.csv', 'identifier\nCO 1\n'));
    await page.getByRole('button', { name: 'Import 1 Valid Cows' }).click();

    await expect(page.getByRole('alert')).toContainText('The cows could not be saved');
    await expect(page.getByRole('button', { name: 'Import 1 Valid Cows' })).toBeEnabled();
  });

  test('shows per-row errors and imports only the valid rows', async ({ adminPage: page }) => {
    await page
      .locator('#cow-import-file')
      .setInputFiles(
        csvFile(
          'with-errors.csv',
          `${HEADER},color\nCO 1,Luna,2021-03-15,TPI,6,3.8,PREGNANT,black\n,NoId,,,,,,\nCO 3,Mala,31/02/2021,BEEF,12,abc,OPEN,white\nco 1,Dup,,,,,,\n`,
        ),
      );

    const summary = page.getByTestId('import-summary');
    await expect(summary).toContainText('4 rows');
    await expect(summary).toContainText('1 valid');
    await expect(summary).toContainText('3 with errors');
    await expect(page.getByText('Ignored columns (not recognized): color')).toBeVisible();

    const rows = page.getByTestId('import-rows');
    await expect(rows).toContainText('identifier: required.');
    await expect(rows).toContainText("date_of_birth: '31/02/2021' is not a valid date");
    await expect(rows).toContainText(
      "objective: 'BEEF' is not one of TPI, FERTILITY, HEALTH, MILK, SHOW.",
    );
    await expect(rows).toContainText("STATURE: '12' must be between 1 and 9.");
    await expect(rows).toContainText("fat_percent: 'abc' is not a number.");
    await expect(rows).toContainText('identifier: duplicated, first seen in row 2.');

    await page.getByRole('button', { name: 'Import 1 Valid Cows' }).click();

    await expect(page.getByRole('status')).toContainText('1 cows imported');
    await expect(page.getByText('3 rows with errors were skipped.')).toBeVisible();
  });

  test('accepts a Spanish-locale CSV (semicolons, decimal comma, Spanish headers)', async ({
    adminPage: page,
  }) => {
    await page
      .locator('#cow-import-file')
      .setInputFiles(
        csvFile(
          'rebano.csv',
          '\uFEFFIdentificación;Fecha Nacimiento;Grasa;Estado Reproductivo\nCO 10;01/02/2022;3,9;preñada\nCO 11;02/02/2022;4,0;bred\nCO 12;03/02/2022;4,1;embarazada\n',
        ),
      );

    const rows = page.getByTestId('import-rows');
    await expect(rows).toContainText("reproductive_status: 'embarazada' is not one of OPEN, BRED");
    await expect(page.getByTestId('import-summary')).toContainText('2 valid');
  });

  test('accepts a Windows-1252 CSV, as Excel saves it by default', async ({ adminPage: page }) => {
    await page.locator('#cow-import-file').setInputFiles({
      name: 'ansi.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('Identificación;Nombre;Grasa\r\nCO 1;Muñeca;3,8\r\n', 'latin1'),
    });

    await expect(page.getByTestId('import-summary')).toContainText('1 valid');
  });

  test('reads an Excel (.xlsx) file', async ({ adminPage: page }) => {
    const buffer = await writeXlsxFile(
      [
        [{ value: 'identifier' }, { value: 'date_of_birth' }, { value: 'lactation_number' }],
        [
          { value: 'CO 20' },
          { value: new Date(Date.UTC(2021, 2, 15)), type: Date, format: 'yyyy-mm-dd' },
          { value: 2 },
        ],
        [{ value: 'CO 21' }, { value: '2020-01-10' }, { value: 3 }],
      ],
      {},
    ).toBuffer();

    await page.locator('#cow-import-file').setInputFiles({
      name: 'herd.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    });

    await expect(page.getByTestId('import-summary')).toContainText('2 valid');
    await expect(page.getByTestId('import-rows')).toContainText('CO 20');
  });

  test('rejects a file without an identifier column', async ({ adminPage: page }) => {
    await page
      .locator('#cow-import-file')
      .setInputFiles(csvFile('bad.csv', 'nombre,raza\nLuna,Holstein\n'));

    await expect(page.getByRole('alert')).toContainText("The file has no 'identifier' column");
    await expect(page.getByRole('button', { name: 'Import 0 Valid Cows' })).toBeDisabled();
  });

  test('rejects unsupported file types', async ({ adminPage: page }) => {
    await page.locator('#cow-import-file').setInputFiles({
      name: 'herd.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF'),
    });

    await expect(page.getByRole('alert')).toContainText('Could not read herd.pdf');
  });

  test('downloads a CSV template that imports cleanly', async ({ adminPage: page }) => {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV Template' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('moomatch-cows-template.csv');
    const text = await readFile(await download.path(), 'utf-8');
    expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toMatch(
      /^identifier,registration_name,date_of_birth,objective,STATURE,/,
    );

    await page.locator('#cow-import-file').setInputFiles(csvFile('template.csv', text));
    await expect(page.getByTestId('import-summary')).toContainText('1 valid');
  });

  test('downloads an Excel template', async ({ adminPage: page }) => {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel Template' }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('moomatch-cows-template.xlsx');
  });

  test('lists the accepted columns on demand', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Show Columns' }).click();

    const table = page.getByTestId('format-columns');
    await expect(table).toContainText('identifier');
    await expect(table).toContainText('fecha_nacimiento');
    await expect(table).toContainText(
      'CURRENT_TEST_DAY | LACTATION_AVERAGE | MATURE_EQUIVALENT_305D',
    );
  });

  test.describe('in Spanish', () => {
    test.beforeEach(async ({ adminPage: page }) => {
      await page.getByRole('button', { name: /^ES$/ }).click();
      await expect(
        page.getByRole('heading', { name: 'Carga masiva de vacas', level: 1 }),
      ).toBeVisible();
    });

    test('downloads a Spanish CSV template that imports cleanly', async ({ adminPage: page }) => {
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Plantilla CSV' }).click();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toBe('plantilla-vacas-moomatch.csv');
      const text = await readFile(await download.path(), 'utf-8');
      const [header, example] = text.replace(/^\uFEFF/, '').split('\r\n');
      expect(header).toMatch(/^identificacion;nombre_registro;fecha_nacimiento;objetivo;estatura;/);
      expect(example).toContain('PREÑADA');

      await page.locator('#cow-import-file').setInputFiles(csvFile('plantilla.csv', text));
      await expect(page.getByTestId('import-summary')).toContainText('1 válidas');
    });

    test('downloads a Spanish Excel template that imports cleanly', async ({ adminPage: page }) => {
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Plantilla Excel' }).click();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toBe('plantilla-vacas-moomatch.xlsx');
      const buffer = await readFile(await download.path());
      const rows = await readSheet(buffer);
      expect(rows[0].slice(0, 3)).toEqual([
        'identificacion',
        'nombre_registro',
        'fecha_nacimiento',
      ]);

      await page.locator('#cow-import-file').setInputFiles({
        name: 'plantilla.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer,
      });
      await expect(page.getByTestId('import-summary')).toContainText('1 válidas');
    });

    test('still imports an English file, and names columns in Spanish in errors', async ({
      adminPage: page,
    }) => {
      await page
        .locator('#cow-import-file')
        .setInputFiles(
          csvFile(
            'herd.csv',
            'identifier,STATURE,reproductive_status\nCO 1,6,PREGNANT\nCO 2,12,OPEN\n',
          ),
        );

      await expect(page.getByTestId('import-summary')).toContainText('1 válidas');
      await expect(page.getByTestId('import-rows')).toContainText(
        "estatura: '12' debe estar entre 1 y 9.",
      );
    });

    test('lists columns with Spanish names, trait names and option values', async ({
      adminPage: page,
    }) => {
      await page.getByRole('button', { name: 'Ver columnas' }).click();

      const table = page.getByTestId('format-columns');
      await expect(table).toContainText('fecha_nacimiento');
      await expect(table).toContainText('Inserción de ubre anterior');
      await expect(table).toContainText('VACIA | SERVIDA | PREÑADA | SECA | FRESCA');
    });
  });
});
