import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './launch.mjs';
import { technologies } from '../../src/data/technologies.js';

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:5174';
const directory = new URL('../../test-results/', import.meta.url);
const screenshotPath = (name) => fileURLToPath(new URL(name, directory));
await mkdir(directory, { recursive: true });
const browser = await launchBrowser();
const errors = [];
const results = [];
try {
  for (const [name, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
    ['small', { width: 320, height: 568 }],
  ]) {
    const page = await browser.newPage({ viewport });
    page.on('pageerror', (error) => errors.push(error.message));
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto(`${baseURL}/stack?diagnostics=1`, { waitUntil: 'networkidle' });
    await page.locator('.stack-arena[data-ready="true"]').waitFor();
    await page.waitForTimeout(800);
    assert.equal(await page.locator('.tech-ball').count(), technologies.length);
    assert.equal(
      requests.some((url) => /\.glb|\.hdr|AvatarStage/.test(url)),
      false,
      'Direct stack entry must not load the hidden avatar',
    );
    const before = await page.evaluate(() => window.__portfolioStack.snapshot());
    await page.screenshot({
      path: screenshotPath(`stack-${name}.png`),
    });
    await page.locator('.stack-arena').click({
      position: { x: before.width / 2, y: before.height / 2 },
    });
    await page.waitForTimeout(550);
    const scattered = await page.evaluate(() => window.__portfolioStack.snapshot());
    await page.screenshot({
      path: screenshotPath(`stack-${name}-scatter.png`),
    });
    assert.ok(
      scattered.spread > before.spread * 1.09,
      `${name}: balls must spread after an impulse (${before.spread} -> ${scattered.spread})`,
    );
    await page.mouse.move(5, 5);
    await page.waitForTimeout(5500);
    const gathered = await page.evaluate(() => window.__portfolioStack.snapshot());
    assert.ok(
      gathered.spread < scattered.spread * 0.94,
      `${name}: central attraction must gather the balls again`,
    );
    assert.ok(gathered.collisions > 0, 'Bodies must actually collide');
    for (const ball of gathered.bodies) {
      assert.ok(ball.x >= ball.radius - 1 && ball.x <= gathered.width - ball.radius + 1);
      assert.ok(ball.y >= ball.radius - 1 && ball.y <= gathered.height - ball.radius + 1);
    }
    await page.getByRole('button', { name: 'Pause ambient motion' }).click();
    const paused = await page.evaluate(() => window.__portfolioStack.snapshot().bodies);
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(() => window.__portfolioStack.snapshot().bodies), paused);
    await page.getByRole('button', { name: 'Resume ambient motion' }).click();
    await page
      .getByRole('group', { name: 'Filter technologies' })
      .getByRole('button', { name: /Languages/ })
      .click();
    assert.equal(await page.locator('.tech-ball').count(), 5);
    await page.getByRole('button', { name: 'Python — Languages', exact: true }).focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.stack-selection-name').innerText(), 'Python');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false, `${name}: no horizontal overflow`);
    results.push({
      name,
      before: before.spread,
      scattered: scattered.spread,
      gathered: gathered.spread,
      collisions: gathered.collisions,
    });
    console.log(
      `PASS ${name}: stack gathers, scatters, collides, pauses, filters and supports keyboard selection`,
    );
    await page.close();
  }
  const reduced = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  reduced.on('pageerror', (error) => errors.push(error.message));
  await reduced.goto(`${baseURL}/stack?diagnostics=1`, { waitUntil: 'networkidle' });
  await reduced.locator('.stack-arena[data-ready="true"]').waitFor();
  const still = await reduced.evaluate(() => window.__portfolioStack.snapshot().bodies);
  await reduced.waitForTimeout(500);
  assert.deepEqual(await reduced.evaluate(() => window.__portfolioStack.snapshot().bodies), still);
  assert.equal(await reduced.locator('.stack-playbar, #stack-instructions').count(), 0);
  await reduced.close();
  console.log('PASS reduced motion: technology balls remain still and accessible');

  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${baseURL}/work?diagnostics=1`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__portfolioAvatar?.loaded, undefined, { timeout: 45000 });
  await page.waitForTimeout(1200);
  const avatar = await page.evaluate(() => ({
    expression: window.__portfolioAvatar.expression,
    gaze: window.__portfolioAvatar.gazeForward,
  }));
  assert.equal(avatar.expression.type, 'closed-mouth-smile');
  assert.equal(avatar.expression.morphTarget, 'referenceSmile');
  assert.equal(avatar.expression.sourceAssetUnchanged, false);
  assert.equal(avatar.expression.strength, 1);
  // The geometry suite measures the actual GLB morph deltas in metres.
  assert.ok(
    avatar.gaze[2] > 0.97 && Math.abs(avatar.gaze[1]) < 0.15,
    `Face should aim forward: ${avatar.gaze}`,
  );
  await page.screenshot({
    path: screenshotPath('avatar-smile-forward.png'),
  });
  await page.screenshot({
    path: screenshotPath('avatar-smile-closeup.png'),
    clip: { x: 210, y: 60, width: 370, height: 440 },
  });
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    assert.equal(new URL(page.url()).pathname, '/work', 'Resizing must retain the active chapter');
    for (const index of [0, 1, 2]) {
      await page.locator('.project-tabs button').nth(index).click();
      const type = await page.locator('#work-title').evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          font: style.fontFamily,
          style: style.fontStyle,
          height: element.getBoundingClientRect().height,
          line: parseFloat(style.lineHeight),
          overflow: element.scrollWidth > element.clientWidth,
        };
      });
      assert.equal(type.style, 'normal');
      assert.match(type.font, /Manrope/);
      assert.ok(
        type.height < type.line * 1.2 && !type.overflow,
        `Project ${index} must fit on one line at ${viewport.width}px`,
      );
    }
  }
  const italic = await page
    .locator('body *')
    .evaluateAll((elements) =>
      elements
        .filter(
          (element) =>
            element.textContent.trim() && getComputedStyle(element).fontStyle === 'italic',
        )
        .map((element) => element.className),
    );
  assert.deepEqual(italic, []);
  console.log('PASS forward-facing smile and upright, single-line project typography');
  results.push({ avatar });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page
    .locator('#chapter-menu')
    .getByRole('button', { name: /Tech stack/ })
    .click();
  await page.locator('.stack-arena[data-ready="true"]').waitFor();
  await page.waitForTimeout(1600);
  const hiddenFrames = await page.evaluate(() => window.__portfolioAvatar.frameCount);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__portfolioAvatar.frameCount), hiddenFrames);
  await page.goBack();
  await page.waitForFunction((count) => window.__portfolioAvatar.frameCount > count, hiddenFrames);
  assert.equal(new URL(page.url()).pathname, '/work');
  assert.equal(await page.locator('.stack-arena').count(), 0);
  assert.equal(await page.evaluate(() => typeof window.__portfolioStack), 'undefined');
  console.log('PASS chapter navigation releases physics and resumes the avatar after history back');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await writeFile(
    new URL('stack-review.json', directory),
    JSON.stringify({ results, errors }, null, 2),
  );
}
