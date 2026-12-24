import { expect, test } from './support/fixtures';

/**
 * Main interaction on each screen, against the services' in-app mock data (the backend is faked
 * as unavailable). Assertions stick to behavior and copy, not to the specific mock numbers.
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

    await expect(page).toHaveURL(/\/herd-optimization\/setup$/);
  });

  test('shows herds from the API with their headcount', async ({ adminPage: page }) => {
    const mainHerd = page.locator('tbody tr', { hasText: 'Main Herd' });
    await expect(mainHerd).toContainText('2');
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
  test('history rows expand to show their detail', async ({ adminPage: page }) => {
    await page.goto('/recommendations/history');
    const firstRow = page.locator('tbody tr').first();
    await expect(firstRow).toBeVisible();

    await firstRow.click();

    await expect(page.getByText(/Full audit trail for .* will appear here/)).toBeVisible();
  });

  test('confirming a recommended mating asks first, then returns to history', async ({
    adminPage: page,
  }) => {
    await page.goto('/recommendations/cow-123');
    await expect(page.getByRole('heading', { name: /Mating Recommendation/ })).toBeVisible();
    await expect(page.getByText('Why this Bull')).toBeVisible();

    await page.getByRole('button', { name: 'Confirm Mating' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/recommendations\/cow-123$/);

    await page.getByRole('button', { name: 'Confirm Mating' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();

    await expect(page).toHaveURL(/\/recommendations\/history$/);
  });

  test('discarding a recommendation returns to history', async ({ adminPage: page }) => {
    await page.goto('/recommendations/cow-123');

    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard', exact: true }).click();

    await expect(page).toHaveURL(/\/recommendations\/history$/);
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
  test('landing lists recent jobs and opens their results', async ({ adminPage: page }) => {
    await page.goto('/herd-optimization');
    await expect(page.getByText('Recent Jobs')).toBeVisible();

    await page.locator('a[href^="/herd-optimization/results/"]').first().click();

    await expect(page).toHaveURL(/\/herd-optimization\/results\/.+/);
    await expect(page.getByText('Detailed Mating Assignments')).toBeVisible();
  });

  test('setup → start produces a results page', async ({ adminPage: page }) => {
    await page.goto('/herd-optimization');
    await page.getByRole('link', { name: /Configure/ }).click();
    await expect(page).toHaveURL(/\/herd-optimization\/setup$/);
    await expect(page.getByText('2. Bull Pool Selection')).toBeVisible();

    await page.getByRole('button', { name: 'Start Optimization' }).click();

    await expect(page).toHaveURL(/\/herd-optimization\/results\/.+/);
    await expect(page.getByText('Optimization Engine Completed')).toBeVisible();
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
