import { expect, mockBackend, signIn, test } from './support/fixtures';

/** Every screen reachable from the side nav renders its own heading with no uncaught errors. */
const SCREENS = [
  { nav: 'Dashboard', url: /\/dashboard$/, heading: 'Dashboard' },
  { nav: 'Herd Management', url: /\/herds$/, heading: 'Herd Management' },
  { nav: 'Cows', url: /\/cows\?herdId=herd-1$/, heading: 'Cows' },
  { nav: 'Cow Intake', url: /\/cows\/intake$/, heading: 'Manual Cow Intake' },
  { nav: 'New Recommendation', url: /\/recommendations\/new$/, heading: 'New Recommendation' },
  {
    nav: 'Recommendation History',
    url: /\/recommendations\/history$/,
    heading: 'Recommendation History',
  },
  { nav: 'Mating Outcomes', url: /\/mating-outcomes$/, heading: 'Mating Outcomes' },
  {
    nav: 'Whole-Herd Optimization',
    url: /\/herd-optimization$/,
    heading: 'Whole-Herd Optimization',
  },
  { nav: 'Program Configuration', url: /\/program-config$/, heading: 'Program Configuration' },
  { nav: 'User Management', url: /\/users$/, heading: 'User Management' },
];

test.describe('Signed-in navigation', () => {
  for (const screen of SCREENS) {
    test(`side nav opens ${screen.nav}`, async ({ adminPage: page }) => {
      await page.getByRole('navigation').getByRole('link', { name: screen.nav }).click();

      await expect(page).toHaveURL(screen.url);
      await expect(page.getByRole('heading', { name: screen.heading, level: 1 })).toBeVisible();
    });
  }

  test('a technician does not see the admin-only screens', async ({ page, pageErrors: _ }) => {
    await mockBackend(page, { role: 'BREEDER_TECHNICIAN' });
    await signIn(page);

    await expect(page.getByRole('link', { name: 'Cow Intake' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Program Configuration' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'User Management' })).toHaveCount(0);
  });

  test('unknown routes fall back to the dashboard', async ({ adminPage: page }) => {
    await page.goto('/no-such-page');

    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('switching language to Spanish translates the shell', async ({ adminPage: page }) => {
    await page.getByRole('button', { name: /^ES$/ }).click();

    await expect(page.getByRole('link', { name: 'Gestión de Rebaños' })).toBeVisible();
  });

  test('log out returns to the login screen and protects routes again', async ({
    adminPage: page,
  }) => {
    await page.getByRole('button', { name: 'Log Out' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/herds');
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('Sign-in provisioning', () => {
  test('a Firebase user without an invitation stays on login with an explanation', async ({
    page,
  }) => {
    await mockBackend(page, { noInvitation: true });
    await page.goto('/login');
    await page.locator('#email').fill('e2e.admin@moomatch.test');
    await page.locator('#password').fill('e2e-password');
    await page.getByRole('button', { name: 'Access Terminal' }).click();

    await expect(
      page.getByText('No pending invitation was found for this account.', { exact: false }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});
