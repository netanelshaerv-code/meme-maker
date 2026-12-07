import { test, expect } from '@playwright/test';

test('home renders RTL with title', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'הממים שלי' })).toBeVisible();
});
