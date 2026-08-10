import { test, expect } from '@playwright/test';

test.setTimeout(60_000);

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
  await expect(page.locator('#house-load-error')).toBeHidden();
  return pageErrors;
}

async function cameraTarget(page) {
  return page.evaluate(() => window.__OH_MY_HOME_TEST__.getCameraTarget());
}

async function waitForCameraTargetToSettle(page) {
  let previous = await cameraTarget(page);
  let stableSamples = 0;

  for (let attempt = 0; attempt < 40; attempt += 1) {
    await page.waitForTimeout(100);
    const current = await cameraTarget(page);
    const movement = Math.max(...current.map((value, index) => Math.abs(value - previous[index])));

    if (movement < 1e-6) {
      stableSamples += 1;
      if (stableSamples >= 3) return current;
    } else {
      stableSamples = 0;
    }

    previous = current;
  }

  throw new Error('Camera target did not settle');
}

async function stabilizeVisibleScene(page) {
  const hotspotToggle = page.locator('#btn-toggle-hotspots.active');
  if (await hotspotToggle.count()) await hotspotToggle.click();

  for (const deviceName of ['空调', '扫拖机器人']) {
    const poweredCards = page.locator('.device-card.on').filter({ hasText: deviceName });
    while (await poweredCards.count()) {
      await poweredCards.first().locator('.toggle-switch').evaluate(toggle => toggle.click());
    }
  }
}

async function canvasSnapshot(page, bounds) {
  return page.screenshot({
    clip: {
      x: bounds.x + bounds.width * 0.35,
      y: bounds.y + bounds.height * 0.3,
      width: bounds.width * 0.3,
      height: bounds.height * 0.35
    }
  });
}

async function expectLivingRoomNavigation(page) {
  const livingRoom = page.locator('.room-chip[data-room="living"]');
  await expect(livingRoom).toBeVisible();
  const before = await cameraTarget(page);
  await livingRoom.click();
  await expect.poll(() => cameraTarget(page)).not.toEqual(before);
  return waitForCameraTargetToSettle(page);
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
  const wholeHouseTarget = await waitForCameraTargetToSettle(page);
  await stabilizeVisibleScene(page);
  const livingTarget = await expectLivingRoomNavigation(page);
  expect(livingTarget).not.toEqual(wholeHouseTarget);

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
  const beforeZoom = await canvasSnapshot(page, bounds);
  await page.waitForTimeout(250);
  expect((await canvasSnapshot(page, bounds)).equals(beforeZoom)).toBe(true);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(500);
  expect((await canvasSnapshot(page, bounds)).equals(beforeZoom)).toBe(false);

  await page.locator('#btn-reset-cam').click();
  const resetTarget = await waitForCameraTargetToSettle(page);
  expect(resetTarget).toEqual(wholeHouseTarget);

  await expectPromptModelPublication(page);
  expect(pageErrors).toEqual([]);
});

test('loads and navigates the real house at 390x844', async ({ page }) => {
  const pageErrors = await openLoadedHouse(page, { width: 390, height: 844 });

  await expect(page.locator('#canvas-container canvas')).toBeVisible();
  await expect(page.locator('#room-list')).toBeVisible();
  const mobileLayout = await page.evaluate(() => {
    const cardBounds = document.querySelector('.sidebar-right .device-card')?.getBoundingClientRect();
    return {
      documentFitsViewport: document.documentElement.scrollWidth <= window.innerWidth,
      smartControlFitsViewport: Boolean(
        cardBounds
        && cardBounds.left >= 0
        && cardBounds.right <= window.innerWidth
        && cardBounds.top >= 0
        && cardBounds.bottom <= window.innerHeight
      )
    };
  });
  expect(mobileLayout).toEqual({
    documentFitsViewport: true,
    smartControlFitsViewport: true
  });

  await page.locator('.sidebar-right .device-card').first().click();
  await expect(page.locator('#device-modal-overlay')).toBeVisible();
  await page.locator('#modal-close-btn').click();
  await expectLivingRoomNavigation(page);
  await expectPromptModelPublication(page);
  expect(pageErrors).toEqual([]);
});
