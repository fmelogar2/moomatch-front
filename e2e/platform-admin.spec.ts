import { expect, mockBackend, signIn, test } from './support/fixtures';

test.describe('Platform administration', () => {
  test('the platform owner sees every farm’s users, sign-ins and invitations', async ({ page, pageErrors: _ }) => {
    await mockBackend(page, { platformOwner: true });
    await signIn(page);

    await page.getByRole('link', { name: 'Platform Administration' }).click();
    await expect(page).toHaveURL(/\/platform$/);
    await expect(page.getByRole('heading', { name: 'Platform Administration', level: 1 })).toBeVisible();

    const usersRow = page.getByRole('row', { name: /tech@other\.farm/ });
    await expect(usersRow).toContainText('Other Farm');
    await expect(usersRow).toContainText('2 Dec 2026');

    await page.getByPlaceholder('Search by email or farm').fill('other');
    await expect(page.getByRole('row', { name: /e2e\.admin@moomatch\.test/ })).toHaveCount(0);

    await page.getByRole('tab', { name: /Recent sign-ins/ }).click();
    await expect(page.getByRole('row', { name: /tech@other\.farm/ })).toContainText('First sign-in');

    await page.getByRole('tab', { name: /Invitations/ }).click();
    await expect(page.getByRole('row', { name: /new@other\.farm/ })).toContainText('Pending');
  });

  test('a farm admin who is not the owner has no link and is sent back from /platform', async ({ adminPage: page }) => {
    await expect(page.getByRole('link', { name: 'Platform Administration' })).toHaveCount(0);
    await page.goto('/platform');
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
