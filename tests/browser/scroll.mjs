import assert from 'node:assert/strict';
import { launchBrowser } from './launch.mjs';
import { chapters } from '../../src/data/chapters.js';

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:5174';
const browser = await launchBrowser();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${baseURL}/?diagnostics=1`, { waitUntil: 'networkidle' });
  assert.equal(
    await page
      .locator('.chapter-rail, .scroll-hint, .meet-digital, #stack-instructions, .header-note')
      .count(),
    0,
  );
  assert.equal(await page.locator('.dialogue').count(), 0);
  async function scroll(id, fraction) {
    await page.evaluate(
      ({ id, fraction }) => {
        const marker = document.getElementById(id);
        scrollTo({ top: marker.offsetTop + marker.clientHeight * fraction, behavior: 'instant' });
      },
      { id, fraction },
    );
    const index = chapters.findIndex((chapter) => chapter.id === id);
    const hold = chapters[index].hold;
    const target = Math.min(4, index + Math.max(0, Math.min(1, (1 + hold) * fraction - hold)));
    await page.waitForFunction(
      (target) =>
        Math.abs(Number(document.querySelector('.experience').dataset.progress) - target) < 0.0001,
      target,
    );
  }
  await scroll('hello', 0.45);
  const early = await page
    .locator('[data-scene="hello"]')
    .evaluate((element) => getComputedStyle(element).transform);
  assert.equal(await page.locator('[data-scene="work"]').getAttribute('inert'), '');
  await scroll('hello', 0.7);
  const later = await page
    .locator('[data-scene="hello"]')
    .evaluate((element) => getComputedStyle(element).transform);
  assert.notEqual(later, early, 'Scene transforms follow the scroll distance');
  assert.equal(await page.locator('[data-scene="hello"]').getAttribute('inert'), '');
  await scroll('hello', 0.45);
  const reversed = await page
    .locator('[data-scene="hello"]')
    .evaluate((element) => getComputedStyle(element).transform);
  const translation = (matrix) => Number(matrix.split(',')[13]);
  assert.ok(
    Math.abs(translation(reversed) - translation(early)) < 1,
    'Reversing scroll retraces the same transition',
  );
  await scroll('work', 0);
  for (const [fraction, index] of [
    [0.05, 0],
    [0.3, 1],
    [0.55, 2],
    [0.05, 0],
  ]) {
    await scroll('work', fraction);
    await page.waitForFunction(
      (index) =>
        document.querySelectorAll('.project-tabs button')[index]?.getAttribute('aria-pressed') ===
        'true',
      index,
    );
    assert.equal(
      await page.locator('.project-tabs button').nth(index).getAttribute('aria-pressed'),
      'true',
    );
  }
  for (const [fraction, index] of [
    [0.05, 0],
    [0.3, 1],
    [0.55, 2],
  ]) {
    await scroll('journey', fraction);
    await page.waitForFunction(
      (index) =>
        document.querySelectorAll('.career-tabs button')[index]?.getAttribute('aria-pressed') ===
        'true',
      index,
    );
    assert.equal(
      await page.locator('.career-tabs button').nth(index).getAttribute('aria-pressed'),
      'true',
    );
  }
  console.log(
    'PASS scroll: reversible transitions, inactive controls, projects and career entries',
  );
  await scroll('stack', 0);
  await page.locator('.stack-arena[data-ready="true"]').waitFor();
  const before = await page.evaluate(() => window.__portfolioStack.snapshot().bodies);
  const arena = await page.locator('.stack-arena').boundingBox();
  await page.mouse.move(arena.x + arena.width / 2, arena.y + arena.height / 2);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => window.__portfolioStack.snapshot().bodies);
  assert.ok(
    after.some(
      (body, index) =>
        Math.hypot(body.x - before[index].x, body.y - before[index].y, body.z - before[index].z) >
        5,
    ),
    'Pointer repels physical spheres',
  );
  const y = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(300);
  assert.ok((await page.evaluate(() => scrollY)) > y, 'The arena preserves native wheel scrolling');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: 'test-results/scroll-stack-desktop.png' });
  console.log('PASS stack: pointer collisions and native wheel scrolling');
  await page.close();

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  mobile.on('pageerror', (error) => errors.push(error.message));
  await mobile.goto(`${baseURL}/stack?diagnostics=1`, { waitUntil: 'networkidle' });
  await mobile.locator('.stack-arena[data-ready="true"]').waitFor();
  const startY = await mobile.evaluate(() => scrollY);
  const session = await mobile.context().newCDPSession(mobile);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 195, y: 580 }],
  });
  for (let y = 550; y >= 350; y -= 25) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 195, y }],
    });
    await mobile.waitForTimeout(25);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.waitForTimeout(350);
  assert.ok(
    (await mobile.evaluate(() => scrollY)) > startY + 80,
    'Swiping over the spheres scrolls the page',
  );
  console.log('PASS touch: the tech stack does not trap vertical swipes');
  await mobile.close();

  const fallback = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  fallback.on('pageerror', (error) => errors.push(error.message));
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return /webgl/.test(type) ? null : original.call(this, type, ...args);
    };
  });
  await fallback.goto(`${baseURL}/stack?diagnostics=1`, { waitUntil: 'networkidle' });
  await fallback.locator('.stack-arena[data-renderer="fallback"][data-ready="true"]').waitFor();
  await fallback.getByRole('button', { name: 'Python — Languages', exact: true }).focus();
  await fallback.keyboard.press('Enter');
  assert.equal(await fallback.locator('.stack-selection-name').innerText(), 'Python');
  const still = await fallback.evaluate(() => window.__portfolioStack.snapshot().bodies);
  await fallback.waitForTimeout(300);
  assert.deepEqual(await fallback.evaluate(() => window.__portfolioStack.snapshot().bodies), still);
  await fallback.getByRole('button', { name: 'Chapters', exact: true }).click();
  await fallback.locator('#chapter-menu').getByRole('button', { name: /Work/ }).click();
  await fallback.locator('.experience[data-chapter="1"]').waitFor();
  assert.equal(
    await fallback.locator('[data-scene="work"]').evaluate((element) => element.style.transform),
    'none',
  );
  console.log('PASS accessibility: no-WebGL selection and reduced-motion navigation');
  await fallback.close();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
