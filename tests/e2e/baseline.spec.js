import { test, expect } from '@playwright/test';

test('renders the existing Three.js canvas', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#canvas-container canvas')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Unhandled');
});
