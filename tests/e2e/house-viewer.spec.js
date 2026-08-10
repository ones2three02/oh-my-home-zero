import { test, expect } from '@playwright/test';

async function openLoadedHouse(page, viewport) {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.setViewportSize(viewport);
  await page.goto('/');
  await page.waitForFunction(
    () => window.__OH_MY_HOME_TEST__?.modelLoadedAt != null,
    undefined,
    { timeout: 10_000 }
  );
  await page.waitForTimeout(1100);
  return pageErrors;
}

async function cameraTarget(page) {
  return page.evaluate(() => window.__OH_MY_HOME_TEST__.getCameraTarget());
}

async function expectLivingRoomNavigation(page) {
  const livingRoom = page.locator('.room-chip[data-room="living"]');
  await expect(livingRoom).toBeVisible();
  const before = await cameraTarget(page);
  await livingRoom.click();
  await expect.poll(() => cameraTarget(page)).not.toEqual(before);
  return cameraTarget(page);
}

async function expectPromptModelPublication(page) {
  const timing = await page.evaluate(() => ({
    loadedAt: window.__OH_MY_HOME_TEST__.modelLoadedAt,
    resource: window.__OH_MY_HOME_TEST__.getModelResourceTiming()
  }));
  expect(timing.resource).not.toBeNull();
  expect(timing.loadedAt).toBeGreaterThanOrEqual(timing.resource.responseEnd);
  expect(timing.loadedAt - timing.resource.responseEnd).toBeLessThanOrEqual(2000);
}

test('loads, navigates, selects, zooms, and resets at 1440x900', async ({ page }) => {
  const pageErrors = await openLoadedHouse(page, { width: 1440, height: 900 });

  await expect(page.locator('#canvas-container canvas')).toBeVisible();
  await expect(page.locator('#room-list')).toBeVisible();
  const livingTarget = await expectLivingRoomNavigation(page);

  const selected = await page.evaluate(() => (
    window.__OH_MY_HOME_TEST__.selectEntity('sofa-living')
  ));
  expect(selected).toBe(true);
  await expect(page.locator('#entity-panel')).toBeVisible();
  await expect(page.locator('#entity-name')).toContainText('sofa-living');
  await expect(page.locator('#entity-type')).toHaveText('furniture');
  await expect(page.locator('#entity-room')).toHaveText('living');
  await expect(page.locator('#entity-dimensions')).toContainText('m');

  const canvas = page.locator('#canvas-container canvas');
  const bounds = await canvas.boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(100);

  await page.locator('#btn-reset-cam').click();
  await expect.poll(() => cameraTarget(page)).not.toEqual(livingTarget);

  await expectPromptModelPublication(page);
  expect(pageErrors).toEqual([]);
});

test('loads and navigates the real house at 390x844', async ({ page }) => {
  const pageErrors = await openLoadedHouse(page, { width: 390, height: 844 });

  await expect(page.locator('#canvas-container canvas')).toBeVisible();
  await expect(page.locator('#room-list')).toBeVisible();
  await expectLivingRoomNavigation(page);
  await expectPromptModelPublication(page);
  expect(pageErrors).toEqual([]);
});
