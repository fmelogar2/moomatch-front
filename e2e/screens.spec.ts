import { expect, mockBackend, signIn, test } from './support/fixtures';

/**
 * Main interaction on each screen, against the faked API of support/fixtures.ts, or the in-app mock
 * data of the screens not wired to the backend yet.
 */

test.describe('Dashboard', () => {
  test('shows the KPI cards and the genetic progress chart', async ({ adminPage: page }) => {
    await expect(page.getByText('Total Herd Size')).toBeVisible();
    await expect(page.getByText('Active Breeding Recommendations')).toBeVisible();
    await expect(page.getByText('Genetic Progress (Rolling 12 Months)')).toBeVisible();
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  test('"View All Runs" opens the recommendation history', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'View All Runs' }).click();

    await expect(page).toHaveURL(/\/recommendations\/history$/);
  });

  test('"Configure" starts a new optimization run', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Configure' }).click();

    await expect(page).toHaveURL(/\/herd-optimization\/setup$/);
  });
});

test.describe('Herd management', () => {
  test.beforeEach(async ({ adminPage: page }) => {
    await page.goto('/herds');
  });

  test('lists active herds and opens optimization from a herd row', async ({ adminPage: page }) => {
    await expect(page.getByText('Active Herds')).toBeVisible();
    const firstHerd = page.locator('tbody tr').first();
    await expect(firstHerd).toBeVisible();

    await firstHerd.click();

    await expect(page).toHaveURL(/\/herd-optimization\/setup\?herdId=herd-1$/);
    await expect(page.getByLabel('Herd', { exact: true })).toHaveValue('herd-1');
  });

  test('shows herds from the API with their headcount', async ({ adminPage: page }) => {
    const mainHerd = page.locator('tbody tr', { hasText: 'Main Herd' });
    await expect(mainHerd).toContainText('3');
    await expect(mainHerd).toContainText('Confinement');
    await expect(page.locator('tbody tr', { hasText: 'Old Herd' })).toContainText('Inactive');
  });

  test('"Create New Herd" creates a herd and adds it to the list', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Create New Herd' }).click();
    await page.getByRole('button', { name: 'Create herd' }).click();
    await expect(page.getByRole('alert')).toHaveText('Name is required.');

    await page.getByLabel('Name').fill('Lote Norte');
    await page.getByLabel('Management system').selectOption('GRAZING');
    await page.getByRole('button', { name: 'Create herd' }).click();

    await expect(page.locator('tbody tr', { hasText: 'Lote Norte' })).toContainText('Grazing');
  });

  test('"Run Whole-Herd Optimization" opens the setup', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Run Whole-Herd Optimization' }).click();

    await expect(page).toHaveURL(/\/herd-optimization\/setup$/);
  });
});

test.describe('Recommendations', () => {
  test('requesting one for a cow opens her ranked bulls with the reasons', async ({ adminPage: page }) => {
    await page.getByRole('link', { name: 'New Recommendation' }).click();
    // The only active herd is preselected; the objective starts from the cow's own.
    await page.getByLabel('Cow', { exact: true }).selectOption({ label: 'CO 1001' });
    await expect(page.getByRole('radio', { name: /^Milk/ })).toBeChecked();
    const sent = page.waitForRequest((r) => r.url().endsWith('/api/recommendations') && r.method() === 'POST');
    await page.getByRole('button', { name: 'Show recommended bulls' }).click();

    expect((await sent).postDataJSON()).toEqual({ cowId: 'cow-1', objective: 'MILK' });
    await expect(page).toHaveURL(/\/recommendations\/rec-1$/);
    await expect(page.getByRole('heading', { name: 'Mating Recommendation: Cow CO 1001' })).toBeVisible();
    await expect(page.getByText('Corrects: Udder Depth')).toBeVisible();
    await expect(page.getByText('Watch: Rump Angle')).toBeVisible();
    await expect(page.getByText('3.13%')).toBeVisible();
    await expect(page.getByText('Evaluation data from the USA, compared directly on its scale.')).toBeVisible();

    await page.getByRole('button', { name: /SONA/ }).click();
    await expect(page.getByText('Evaluation data from his home country, compared directly on its scale.')).toBeVisible();
    await expect(page.getByTestId('kinship-gap')).toHaveText('No known kinship (maternal pedigree missing)');
  });

  test('a cow that cannot be bred gets the reason, not a recommendation', async ({ adminPage: page }) => {
    await page.goto('/recommendations/new');
    await page.getByLabel('Cow', { exact: true }).selectOption({ label: 'CO 1003' });
    await page.getByRole('button', { name: 'Show recommended bulls' }).click();

    await expect(page.getByRole('alert')).toContainText('she is pregnant');
    await expect(page).toHaveURL(/\/recommendations\/new$/);
  });

  test('confirming saves the chosen bull after asking, and the history shows it', async ({ adminPage: page }) => {
    await page.goto('/recommendations/rec-1');
    await page.getByRole('button', { name: /SONA/ }).click();
    await page.getByRole('button', { name: 'Confirm Mating' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Confirm SONA for cow CO 1001?');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/recommendations\/rec-1$/);

    await page.getByRole('button', { name: 'Confirm Mating' }).click();
    const sent = page.waitForRequest((r) => r.url().endsWith('/rec-1/confirm'));
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();

    expect((await sent).postDataJSON()).toEqual({ bullId: 'bull-2' });
    await expect(page).toHaveURL(/\/recommendations\/history$/);
    const row = page.getByRole('row', { name: /CO 1001/ });
    await expect(row).toContainText('Confirmed');
    await expect(row).toContainText('SONA');

    await row.getByRole('link').click();
    await expect(page.getByRole('heading', { name: /CO 1001/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm Mating' })).toHaveCount(0);
  });

  test('discarding needs a reason', async ({ adminPage: page }) => {
    await page.goto('/recommendations/rec-1');
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    const submit = page.getByRole('button', { name: 'Discard recommendation' });
    await expect(submit).toBeDisabled();
    await page.getByLabel('Why are you discarding this recommendation?').fill('Too tall');
    await submit.click();

    await expect(page).toHaveURL(/\/recommendations\/history$/);
    await expect(page.getByRole('row', { name: /CO 1001/ })).toContainText('Discarded');
  });

  test('history rows expand to show who, why and the versions; CSV downloads', async ({ adminPage: page }) => {
    await page.goto('/recommendations/history');
    await page.getByRole('row', { name: /CO 1002/ }).click();
    await expect(page.getByText('None of the 12 bulls meets the conditions. Excluded: 9 by reliability, 3 by inbreeding.')).toBeVisible();
    await expect(page.getByText('configuration 3 · scoring v1-complementarity · bulls pool-1')).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  });

  test('a failing backend shows an error, never sample data', async ({ page, pageErrors: _ }) => {
    await mockBackend(page, { matingDown: true });
    await signIn(page);
    for (const url of ['/recommendations/history', '/recommendations/rec-1', '/herd-optimization', '/herd-optimization/setup', '/herd-optimization/results/job-1']) {
      await page.goto(url);
      await expect(page.getByRole('alert'), url).toHaveText('The server could not complete this. Try again.');
      await expect(page.locator('tbody tr'), url).toHaveCount(0);
    }
  });
});

test.describe('Mating outcomes', () => {
  test('logs an outcome for a pending mating and removes it from the queue', async ({
    adminPage: page,
  }) => {
    await page.goto('/mating-outcomes');
    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);

    await rows.first().click();
    await expect(page.getByRole('heading', { name: /Log Outcome:/ })).toBeVisible();
    await page.getByRole('button', { name: 'Heifer' }).click();
    await page.getByRole('button', { name: 'Save Outcome' }).click();

    await expect(page.getByRole('heading', { name: /Log Outcome:/ })).toHaveCount(0);
    await expect(rows).toHaveCount(before - 1);
  });
});

test.describe('Whole-herd optimization', () => {
  test('landing lists the runs newest first and opens the plan with its reasons', async ({ adminPage: page }) => {
    await page.goto('/herd-optimization');
    const runs = page.locator('a[href^="/herd-optimization/results/"]');
    await expect(runs).toHaveCount(2);
    await expect(runs.nth(1)).toContainText('Failed');
    await runs.first().click();

    await expect(page).toHaveURL(/\/herd-optimization\/results\/job-1$/);
    await expect(page.getByText('2 of 3')).toBeVisible();
    const row = page.getByRole('row', { name: /CO 1001/ });
    await expect(row).toContainText('JACO');
    await row.getByRole('button', { name: 'Why' }).click();
    await expect(page.getByText('Corrects: Udder Depth')).toBeVisible();
    await expect(page.getByText('Cows without a bull (1)')).toBeVisible();
    await expect(page.getByText(/she is pregnant/)).toBeVisible();
  });

  test('a failed run shows its error', async ({ adminPage: page }) => {
    await page.goto('/herd-optimization/results/job-2');
    await expect(page.getByText('The run failed')).toBeVisible();
    await expect(page.getByText('boom')).toBeVisible();
  });

  test('setup saves the changed cap, starts the run and opens its plan', async ({ adminPage: page }) => {
    await page.goto('/herd-optimization');
    await page.getByRole('link', { name: /Configure/ }).click();
    await page.getByRole('button', { name: /^Fertility/ }).click();
    await page.getByLabel('Max matings of JACO').fill('1');
    const cap = page.waitForRequest((r) => r.url().endsWith('/bull-1/usage-caps') && r.method() === 'PUT');
    const run = page.waitForRequest((r) => r.url().endsWith('/herds/herd-1/jobs') && r.method() === 'POST');
    await page.getByRole('button', { name: 'Start Optimization' }).click();

    expect((await cap).postDataJSON()).toEqual({ herdId: 'herd-1', season: String(new Date().getFullYear()), maxMatings: 1 });
    expect((await run).postDataJSON()).toEqual({ objective: 'FERTILITY' });
    await expect(page).toHaveURL(/\/herd-optimization\/results\/job-3$/);
    await expect(page.getByText('Plan finished')).toBeVisible();
  });

  test('a technician sees the caps but cannot change them', async ({ page, pageErrors: _ }) => {
    await mockBackend(page, { role: 'BREEDER_TECHNICIAN' });
    await signIn(page);
    await page.goto('/herd-optimization/setup');
    await expect(page.getByRole('row', { name: /JACO/ })).toContainText('No limit');
    await expect(page.getByLabel('Max matings of JACO')).toHaveCount(0);
  });
});

test.describe('Program configuration (admin)', () => {
  test('saves thresholds and shows the change history', async ({ adminPage: page }) => {
    await page.goto('/program-config');
    await expect(page.getByRole('heading', { name: 'Genetic Thresholds' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Configuration History' })).toBeVisible();

    const save = page.getByRole('button', { name: 'Save Configuration' });
    await save.click();

    await expect(save).toBeEnabled();
    await expect(page.getByText(/Someone else changed this configuration/)).toHaveCount(0);
  });
});

test.describe('User management (admin)', () => {
  test.beforeEach(async ({ adminPage: page }) => {
    await page.goto('/users');
    await expect(page.getByText('Total Users')).toBeVisible();
  });

  test('sends an invitation from the invite form', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Invite User' }).click();
    await page.locator('input[name="inviteEmail"]').fill('new.tech@farm.test');

    await page.getByRole('button', { name: 'Send Invite' }).click();

    await expect(page.locator('input[name="inviteEmail"]')).toHaveCount(0);
  });

  test('shows each technician’s herds and lets the admin change them (HERD-4)', async ({ adminPage: page }) => {
    const techRow = page.getByRole('row', { name: /tech@farm\.test/ });
    await expect(techRow).toContainText('Main Herd');
    await expect(page.getByRole('row', { name: /e2e\.admin@moomatch\.test/ })).toContainText('All Herds');

    await techRow.getByRole('button', { name: 'Edit Role' }).click();
    const herds = page.getByTestId('edit-herds-user-2');
    await expect(herds.getByRole('checkbox', { name: 'Main Herd' })).toBeChecked();
    // Inactive herds that are not assigned are not offered.
    await expect(herds.getByRole('checkbox', { name: 'Old Herd' })).toHaveCount(0);

    await herds.getByRole('checkbox', { name: 'Main Herd' }).uncheck();
    await expect(herds).toContainText('With no herd assigned, the technician sees no herd.');
    const saved = page.waitForRequest((r) => r.url().endsWith('/backoffice/users/user-2/herds') && r.method() === 'PUT');
    await techRow.getByRole('button', { name: 'Save' }).click();

    expect((await saved).postDataJSON()).toEqual({ herdIds: [] });
    await expect(techRow).toContainText('No herds assigned');
  });

  test('invites a technician with the herds they will work with', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Invite User' }).click();
    await page.locator('input[name="inviteEmail"]').fill('scoped.tech@farm.test');
    await page.getByTestId('invite-herds').getByRole('checkbox', { name: 'Main Herd' }).check();

    const sent = page.waitForRequest((r) => r.url().endsWith('/backoffice/users/invitations') && r.method() === 'POST');
    await page.getByRole('button', { name: 'Send Invite' }).click();

    expect((await sent).postDataJSON()).toEqual({ email: 'scoped.tech@farm.test', role: 'BREEDER_TECHNICIAN', herdScope: ['herd-1'] });
  });

  test('opens and cancels the role editor', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Edit Role' }).first().click();
    const cancel = page.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeVisible();

    await cancel.click();

    await expect(cancel).toHaveCount(0);
  });

  test('deactivating a user asks for confirmation first', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: 'Deactivate' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Deactivate User' });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Deactivate' }).click();

    await expect(dialog).toHaveCount(0);
  });
});
