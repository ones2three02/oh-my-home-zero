import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const { PNG } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');

test.setTimeout(60_000);

async function openLoadedHouse(page, viewport) {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.setViewportSize(viewport);
  await page.goto('/');
  await page.waitForFunction(
    () => window.__OH_MY_HOME_TEST__?.modelLoadedAt != null,
    undefined,
    { timeout: 20_000 }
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

function colorDistribution(buffer) {
  const { data, width, height } = PNG.sync.read(buffer);
  let visiblePixels = 0;
  let nearWhitePixels = 0;
  let materialColorPixels = 0;

  for (let index = 0; index < data.length; index += 4) {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const brightest = Math.max(red, green, blue);
    const darkest = Math.min(red, green, blue);

    // Ignore the dark scene background so the probe describes the visible house.
    if (brightest < 80) continue;
    visiblePixels += 1;
    if (darkest >= 235) nearWhitePixels += 1;
    if (brightest - darkest >= 20) materialColorPixels += 1;
  }

  return {
    height,
    materialColorRatio: materialColorPixels / visiblePixels,
    nearWhiteRatio: nearWhitePixels / visiblePixels,
    visiblePixels,
    width
  };
}

async function visibleHouseColorDistribution(page) {
  const canvas = page.locator('#canvas-container canvas');
  const bounds = await canvas.boundingBox();
  expect(bounds).not.toBeNull();
  const buffer = await page.screenshot({
    clip: {
      x: bounds.x + bounds.width * 0.25,
      y: bounds.y + bounds.height * 0.18,
      width: bounds.width * 0.5,
      height: bounds.height * 0.58
    }
  });
  return colorDistribution(buffer);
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

test('renders canonical PBR materials without clipping the house to white', async ({ page }) => {
  const pageErrors = await openLoadedHouse(page, { width: 1440, height: 900 });
  await stabilizeVisibleScene(page);

  const unselected = await visibleHouseColorDistribution(page);
  const selected = await page.evaluate(() => (
    window.__OH_MY_HOME_TEST__.selectEntity('sofa-living')
  ));
  expect(selected).toBe(true);
  const selectedDistribution = await visibleHouseColorDistribution(page);
  await expectLivingRoomNavigation(page);
  const livingRoomDistribution = await visibleHouseColorDistribution(page);

  const distributions = JSON.stringify({
    livingRoom: livingRoomDistribution,
    selected: selectedDistribution,
    unselected
  });
  expect(unselected.visiblePixels, distributions).toBeGreaterThan(10_000);
  expect(unselected.nearWhiteRatio, distributions).toBeLessThan(0.75);
  expect(unselected.materialColorRatio, distributions).toBeGreaterThan(0.03);
  expect(selectedDistribution.nearWhiteRatio).toBeLessThan(0.75);
  expect(selectedDistribution.materialColorRatio).toBeGreaterThan(0.03);
  expect(livingRoomDistribution.visiblePixels, distributions).toBeGreaterThan(10_000);
  expect(livingRoomDistribution.materialColorRatio, distributions).toBeGreaterThan(0.03);
  expect(pageErrors).toEqual([]);
});

test('loads and navigates the real house at 390x844', async ({ page }) => {
  const pageErrors = await openLoadedHouse(page, { width: 390, height: 844 });

  await expect(page.locator('#canvas-container canvas')).toBeVisible();
  await expect(page.locator('#room-list')).toBeVisible();
  const mobileLayout = await page.evaluate(() => {
    const header = document.querySelector('.app-header');
    const toolbar = document.querySelector('.view-toolbar');
    const leftBounds = document.querySelector('.sidebar-left')?.getBoundingClientRect();
    const rightBounds = document.querySelector('.sidebar-right')?.getBoundingClientRect();
    const cardBounds = document.querySelector('.sidebar-right .device-card')?.getBoundingClientRect();
    return {
      documentFitsViewport: document.documentElement.scrollWidth <= window.innerWidth,
      headerContentFits: Boolean(header && header.scrollWidth <= header.clientWidth),
      meaningfulCanvasHeight: leftBounds && rightBounds
        ? Math.max(0, rightBounds.top - leftBounds.bottom)
        : 0,
      smartControlFitsViewport: Boolean(
        cardBounds
        && cardBounds.left >= 0
        && cardBounds.right <= window.innerWidth
        && cardBounds.top >= 0
        && cardBounds.bottom <= window.innerHeight
      ),
      toolbarContentFits: Boolean(toolbar && toolbar.scrollWidth <= toolbar.clientWidth)
    };
  });
  expect(mobileLayout.documentFitsViewport).toBe(true);
  expect(mobileLayout.headerContentFits).toBe(true);
  expect(mobileLayout.toolbarContentFits).toBe(true);
  expect(mobileLayout.smartControlFitsViewport).toBe(true);
  expect(mobileLayout.meaningfulCanvasHeight).toBeGreaterThanOrEqual(295);

  const scenePresets = ['home', 'away', 'cinema', 'sleep'];
  for (const preset of scenePresets) {
    const button = page.locator(`.mode-btn[data-mode="${preset}"]`);
    await expect(button).toBeVisible();
    const bounds = await button.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  }

  const initialPower = await page.locator('#stat-power').textContent();
  const awayPreset = page.locator('.mode-btn[data-mode="away"]');
  const livingTv = page.locator('.sidebar-right .device-card').filter({
    hasText: '客厅 75寸 8K 智能电视'
  });
  await awayPreset.click();
  await expect(awayPreset).toHaveClass(/\bactive\b/);
  await expect(page.locator('.mode-btn[data-mode="home"]')).not.toHaveClass(/\bactive\b/);
  await expect(livingTv).not.toHaveClass(/\bon\b/);
  await expect(livingTv.locator('.device-meta .sub')).toContainText('已关闭');
  await expect.poll(() => page.locator('#stat-power').textContent()).not.toBe(initialPower);

  await page.locator('.sidebar-right .device-card').first().click();
  await expect(page.locator('#device-modal-overlay')).toBeVisible();
  await page.locator('#modal-close-btn').click();
  await expectLivingRoomNavigation(page);
  const selected = await page.evaluate(() => (
    window.__OH_MY_HOME_TEST__.selectEntity('sofa-living')
  ));
  expect(selected).toBe(true);
  await expect(page.locator('#entity-panel')).toBeVisible();
  const selectedLayout = await page.evaluate(() => {
    const leftBounds = document.querySelector('.sidebar-left')?.getBoundingClientRect();
    const entityBounds = document.querySelector('#entity-panel')?.getBoundingClientRect();
    return leftBounds && entityBounds
      ? Math.max(0, entityBounds.top - leftBounds.bottom)
      : 0;
  });
  expect(selectedLayout).toBeGreaterThanOrEqual(295);
  await expectPromptModelPublication(page);
  expect(pageErrors).toEqual([]);
});
