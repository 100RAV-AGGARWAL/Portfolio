import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './launch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const artifacts = path.join(root, 'test-results');
const baseURL = process.env.BASE_URL || process.env.PORTFOLIO_TEST_URL || 'http://127.0.0.1:5174';
const studioHDRPath = '/assets/environment/studio-small-09-1k.hdr';
const report = {
  baseURL,
  checks: [],
  errors: [],
  httpErrors: [],
  expectedAssetFailures: [],
  requestFailures: [],
  canceledRequests: [],
  modelRequests: [],
  motionRequests: [],
  environmentRequests: [],
  environmentResponses: [],
  obsoleteTextureRequests: [],
  sourcePhotoRequests: [],
  externalRuntimeRequests: [],
  screenshots: [],
};
let activePage;
await mkdir(artifacts, { recursive: true });

const browser = await launchBrowser();

function monitor(page, scenario, { expectedHttpFailures = [] } = {}) {
  activePage = page;
  page.on('pageerror', (error) => report.errors.push({ scenario, message: error.message }));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/\.(?:glb|gltf|fbx|vrm)$/i.test(url.pathname))
      report.modelRequests.push({ scenario, url: request.url() });
    if (/\/assets\/avatar\/.*\.json$/i.test(url.pathname))
      report.motionRequests.push({ scenario, url: request.url() });
    if (/\.(?:hdr|exr)$/i.test(url.pathname))
      report.environmentRequests.push({ scenario, url: request.url() });
    if (/\/assets\/avatar\/.*\.webp$/i.test(url.pathname))
      report.obsoleteTextureRequests.push({ scenario, url: request.url() });
    if (
      /(?:^|\/)(?:photos|private|docs)\//i.test(url.pathname) ||
      /\/artifacts\/photo-face\//i.test(url.pathname) ||
      /\.(?:heic|heif)$/i.test(url.pathname)
    ) {
      report.sourcePhotoRequests.push({ scenario, url: request.url() });
    }
    if (/^https?:$/.test(url.protocol) && url.origin !== new URL(baseURL).origin) {
      report.externalRuntimeRequests.push({ scenario, url: request.url() });
    }
  });
  page.on('response', (response) => {
    if (/\.(?:hdr|exr)$/i.test(new URL(response.url()).pathname)) {
      report.environmentResponses.push({
        scenario,
        url: response.url(),
        status: response.status(),
      });
    }
    if (response.status() < 400) return;
    const failure = { scenario, url: response.url(), status: response.status() };
    if (
      response.status() === 503 &&
      expectedHttpFailures.includes(new URL(response.url()).pathname)
    )
      report.expectedAssetFailures.push(failure);
    else report.httpErrors.push(failure);
  });
  page.on('requestfailed', (request) => {
    const failure = { scenario, url: request.url(), error: request.failure()?.errorText };
    // Navigation and teardown may cancel unfinished local assets; preserve these in the report.
    if (failure.error?.includes('ERR_ABORTED')) report.canceledRequests.push(failure);
    else report.requestFailures.push(failure);
  });
  page.setDefaultTimeout(15000);
  // Cold browser contexts can stall briefly on shader/asset preparation in CI.
  // Keep interaction deadlines short while allowing navigation to finish.
  page.setDefaultNavigationTimeout(45000);
}

async function check(name, task) {
  const start = Date.now();
  try {
    const details = await task();
    report.checks.push({ name, status: 'passed', milliseconds: Date.now() - start, ...details });
    console.log(`PASS ${name}`);
  } catch (error) {
    let diagnostics;
    if (activePage && !activePage.isClosed()) {
      diagnostics = await activePage
        .evaluate(() => ({
          chapter: document.querySelector('.experience')?.dataset.chapter,
          scrollY: window.scrollY,
          title: document.title,
          buttons: [...document.querySelectorAll('button')].map((button) => button.innerText),
        }))
        .catch(() => null);
      await screenshot(activePage, `failure-${report.checks.length + 1}.png`).catch(() => {});
    }
    report.checks.push({
      name,
      status: 'failed',
      milliseconds: Date.now() - start,
      error: error.message,
      diagnostics,
    });
    console.error(`FAIL ${name}: ${error.message}`);
    throw error;
  }
}

async function screenshot(page, name) {
  await page.screenshot({ path: path.join(artifacts, name), animations: 'disabled' });
  report.screenshots.push(name);
}

async function visit(page) {
  await page.goto(`${baseURL}/?diagnostics=1`, { waitUntil: 'networkidle' });
  await page.waitForFunction(
    () => document.querySelector('.hero-portrait') || document.querySelector('vite-error-overlay'),
  );
  assert.equal(
    await page.locator('vite-error-overlay').count(),
    0,
    'Vite must compile the application without an error overlay',
  );
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.hero-portrait').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('.hero-portrait')?.naturalWidth > 0);
  await page.waitForTimeout(950);
}

async function chapter(page, index) {
  await page.waitForFunction(
    (index) => document.querySelector('.experience')?.dataset.chapter === String(index),
    index,
  );
  // Smooth scroll and scene entrance settle independently of chapter selection.
  await page.waitForTimeout(1050);
}

async function navigate(page, name, index) {
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();
  await page.locator('#chapter-menu').getByRole('button', { name }).click();
  await chapter(page, index);
}

async function noOverflow(page) {
  const sizes = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(sizes.document <= sizes.viewport + 1, `Document overflow: ${JSON.stringify(sizes)}`);
  assert.ok(sizes.body <= sizes.viewport + 1, `Body overflow: ${JSON.stringify(sizes)}`);
  return sizes;
}

async function closeWithEscape(page, opener) {
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(
    await page.locator('body').evaluate((body) => body.classList.contains('detail-open')),
    false,
  );
  assert.equal(
    await opener.evaluate((element) => document.activeElement === element),
    true,
    'Modal returns keyboard focus to its opener',
  );
}

async function showDetail(page, opener) {
  await opener.click();
  await page.getByRole('dialog').waitFor({ state: 'visible' });
  assert.equal(
    await page
      .getByRole('button', { name: 'Close detail' })
      .evaluate((button) => document.activeElement === button),
    true,
  );
  assert.equal(
    await page.locator('body').evaluate((body) => body.classList.contains('detail-open')),
    true,
  );
}

async function projectActionsClearDialogue(page) {
  for (const name of ['See it work', 'How I built it']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click({ trial: true });
    const action = await button.boundingBox();
    const dialogue = await page.locator('.dialogue').boundingBox();
    const overlaps =
      action.x < dialogue.x + dialogue.width &&
      action.x + action.width > dialogue.x &&
      action.y < dialogue.y + dialogue.height &&
      action.y + action.height > dialogue.y;
    assert.equal(overlaps, false, `${name} must remain fully clear of the conversation overlay`);
  }
}

async function avatarRenderDetails(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('.avatar-canvas');
    const rect = canvas.getBoundingClientRect();
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const avatar = window.__portfolioAvatar;
    return {
      type: avatar.type,
      triangles: avatar.triangles,
      meshes: avatar.meshes,
      skinnedMeshes: avatar.skinnedMeshes,
      bones: Array.isArray(avatar.bones) ? avatar.bones.length : avatar.bones,
      animationClips: avatar.animationClips,
      activeClip: avatar.activeClip,
      blendWeights: { ...avatar.blendWeights },
      guide: avatar.guide,
      expression: avatar.expression,
      drawCalls: avatar.drawCalls,
      frameCount: avatar.frameCount,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      cssWidth: rect.width,
      cssHeight: rect.height,
      devicePixelRatio: window.devicePixelRatio,
      renderSize: avatar.renderSize,
      rendererSettings: avatar.rendererSettings,
      studio: avatar.studio,
      materials: avatar.materials,
      effects: avatar.effects,
      webgl: Boolean(gl && !gl.isContextLost()),
    };
  });
}

function assertGuideTextures(details) {
  const materials = details.materials.maps;
  for (const [name, size] of [
    ['Portrait', [1536, 768]],
    ['Ivory cotton', [1024, 768]],
    ['Forearms', [512, 512]],
    ['Graphite twill', [1024, 768]],
  ]) {
    const { colorMap } = materials.find((entry) => entry.name === name);
    assert.deepEqual(colorMap.size, size, name + ' chart is decoded from the GLB');
    assert.equal(colorMap.colorSpace, 'srgb');
  }
  assert.equal(materials.find((m) => m.name === 'Ear')?.type, 'MeshPhysicalMaterial');
  assert.ok(materials.find((m) => m.name === 'Brushed silver')?.metalness > 0.8);
  for (const name of ['Swept hair', 'Porcelain leather', 'White rubber', 'Flat laces'])
    assert.ok(
      materials.some((m) => m.name === name),
      'Rendered material ' + name,
    );
}

async function assertFullFigure(page) {
  // The chapter content fades in while the guide is still moving across the viewport.
  await page.waitForFunction(() => {
    const { figureScale, position } = window.__portfolioAvatar || {};
    if (!position || figureScale >= 0.5) return false;
    const { width, height } = document.querySelector('.avatar-canvas').getBoundingClientRect();
    const x = (position[0] * height) / 1.28;
    return Math.abs(x - (width < 700 ? 0 : width * 0.22)) < 3;
  });
  const bounds = await page.evaluate(async () => {
    const canvas = document.querySelector('.avatar-canvas');
    const rect = canvas.getBoundingClientRect();
    const image = new Image();
    image.src = window.__portfolioAvatar.capture();
    await image.decode();
    const sample = document.createElement('canvas');
    sample.width = Math.round(rect.width);
    sample.height = Math.round(rect.height);
    const ctx = sample.getContext('2d');
    ctx.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
    const opaque = (i) => pixels[i * 4 + 3] > 100;
    let first = sample.height,
      last = 0;
    for (let i = 0; i < sample.width * sample.height; i++) {
      if (!opaque(i)) continue;
      const row = Math.floor(i / sample.width);
      first = Math.min(first, row);
      last = Math.max(last, row);
    }
    const lowerEdge = last - (last - first) * 0.04;
    const cards = [...document.querySelectorAll('.journey-highlights > div')].map((el) =>
      el.getBoundingClientRect(),
    );
    let shoes = 0,
      covered = 0;
    for (let y = Math.floor(lowerEdge); y <= last; y++)
      for (let x = 0; x < sample.width; x++) {
        if (!opaque(y * sample.width + x)) continue;
        shoes++;
        if (cards.some((box) => x > box.left && x < box.right && y > box.top && y < box.bottom))
          covered++;
      }
    return {
      first,
      last,
      shoes,
      covered,
      header: document.querySelector('header').getBoundingClientRect().bottom,
      mask: getComputedStyle(canvas).maskImage,
      height: rect.height,
    };
  });
  assert.equal(bounds.mask, 'none');
  assert.ok(
    bounds.first >= bounds.header - 1 && bounds.last < bounds.height,
    JSON.stringify(bounds),
  );
  assert.ok(bounds.shoes > 12, 'The guide is visible down to the shoes');
  assert.equal(bounds.covered, 0, 'The impact cards clear the shoes');
}

function assertRenderedAvatar(details, minimumScale = 1) {
  assert.equal(
    details.type,
    'personal-human-avatar',
    'The tour uses the supplied personal human avatar',
  );
  assert.equal(details.webgl, true, 'The avatar is rendered by a live WebGL context');
  assert.ok(
    details.skinnedMeshes >= 1,
    `The human model must have a deforming skinned mesh: ${details.skinnedMeshes}`,
  );
  assert.equal(details.bones, 52, 'The supplied human avatar skeleton is loaded');
  assert.ok(
    details.triangles > 20000,
    `Expected detailed human geometry: ${details.triangles} triangles`,
  );
  for (const clip of ['Idle_Loop', 'Idle_Talking_Loop', 'Yes', 'Idle_FoldArms_Loop', 'Wave']) {
    assert.ok(details.animationClips?.includes(clip), `The human motion library includes ${clip}`);
  }
  assertNormalizedWeights(details.blendWeights);
  assert.ok(details.drawCalls > 1, 'Multiple 3D objects must be rendered');
  assert.equal(details.guide?.revision, 'folded-arms-v10');
  assert.equal(details.guide?.pose, 'folded-arms');
  assert.equal(details.meshes, details.skinnedMeshes);
  assertGuideTextures(details);
  assert.equal(details.expression?.morphTarget, 'referenceSmile');
  assert.equal(details.expression.strength, 1, 'The visible smile is selected by default');
  assert.ok(
    details.pixelWidth >= Math.floor(details.cssWidth * minimumScale) - 1,
    `Canvas width must resolve ${minimumScale} pixels per CSS pixel`,
  );
  assert.ok(
    details.pixelHeight >= Math.floor(details.cssHeight * minimumScale) - 1,
    `Canvas height must resolve ${minimumScale} pixels per CSS pixel`,
  );
}

function assertStudioRendering(details) {
  const { rendererSettings, studio, materials, effects } = details;
  assert.equal(
    rendererSettings?.toneMapping,
    'ACESFilmic',
    'The rendered output uses cinematic tone mapping',
  );
  assert.equal(
    rendererSettings.outputColorSpace,
    'srgb',
    'The canvas converts linear lighting to display sRGB',
  );
  assert.equal(rendererSettings.softShadows, true, 'The avatar receives soft directional shadows');
  assert.ok(
    rendererSettings.exposure > 0 && Number.isFinite(rendererSettings.exposure),
    'Display exposure is valid',
  );
  assert.ok(studio?.shadowSize > 0, 'The studio has a shadow map');
  assert.ok(
    studio.keyIntensity > studio.fillIntensity && studio.fillIntensity > 0,
    'The studio retains a stronger key and softer fill',
  );

  const skin = materials.maps.find((m) => m.name === 'Portrait');
  assert.equal(skin.type, 'MeshPhysicalMaterial');
  assert.ok(skin.roughness > 0 && skin.roughness <= 1);
  assert.equal(effects.normalPass, 'skinned-geometry');
  assert.equal(effects?.enabled, true, 'The post-processing pipeline is active');
  assert.equal(effects.ssao, true, 'Ambient occlusion is active');
  assert.equal(effects.bloom, true, 'Highlight bloom is active');
  assert.deepEqual(
    effects.beautySize,
    [details.pixelWidth, details.pixelHeight],
    'The beauty pass resolves the actual canvas dimensions',
  );
  assert.ok(
    effects.aoSize?.every((size, index) => size > 0 && size < effects.beautySize[index]),
    'Ambient occlusion uses a smaller render target',
  );
  assert.ok(
    effects.aoSamples > 0 && effects.aoStrength > 0 && effects.aoStrength < 1,
    'Ambient occlusion has a nonzero, bounded contribution',
  );
  assert.ok(
    effects.bloomStrength > 0 && effects.bloomStrength < 0.1 && effects.bloomThreshold > 1,
    'Bloom is restrained and limited to bright HDR highlights',
  );
  assert.ok(
    effects.drawCalls > details.meshes,
    'The active pipeline actually renders passes beyond the avatar beauty draw',
  );
}

function assertNormalizedWeights(weights) {
  const values = Object.values(weights);
  assert.equal(
    values.length,
    5,
    'Observe independent mixer weights for all five human animation clips',
  );
  assert.ok(
    values.every((value) => Number.isFinite(value) && value >= 0 && value <= 1.001),
    'Clip weights stay within their valid range',
  );
  const total = values.reduce((sum, value) => sum + value, 0);
  assert.ok(
    Math.abs(total - 1) < 0.02,
    `Animation blend weights must sum to one, not collapse into the bind pose: ${JSON.stringify(weights)}`,
  );
  return total;
}

function boneAngleDistances(first, second) {
  const angles = [];
  assert.equal(first.length, second.length, 'Compare the same observed bones');
  for (let index = 0; index < first.length; index += 4) {
    const q1 = first.slice(index, index + 4),
      q2 = second.slice(index, index + 4);
    const norm = Math.hypot(...q1) * Math.hypot(...q2);
    const dot = q1.reduce((sum, value, axis) => sum + value * q2[axis], 0) / norm;
    angles.push(2 * Math.acos(Math.min(1, Math.abs(dot))));
  }
  return angles;
}

async function humanAnimationState(page) {
  return page.evaluate(() => ({
    clip: window.__portfolioAvatar.activeClip,
    weights: { ...window.__portfolioAvatar.blendWeights },
    quaternions: [...window.__portfolioAvatar.poseQuaternions],
  }));
}

async function settledIdle(page) {
  await page.waitForFunction(
    () =>
      window.__portfolioAvatar.activeClip === 'Idle_Loop' &&
      window.__portfolioAvatar.blendWeights?.Idle_Loop >= 0.95,
    undefined,
    { timeout: 20000 },
  );
  const state = await humanAnimationState(page);
  assertNormalizedWeights(state.weights);
  return state;
}

async function samplePose(page, milliseconds, interruption = null) {
  return page.evaluate(
    ({ milliseconds, interruption }) =>
      new Promise((resolve) => {
        const samples = [];
        const started = performance.now();
        const animationStarted = window.__portfolioAvatar.animationTime;
        let interrupted = false;
        function sample(now) {
          const avatar = window.__portfolioAvatar;
          const animationElapsed = (avatar.animationTime - animationStarted) * 1000;
          samples.push({
            time: now - started,
            rotation: [...avatar.poseRotation],
            quaternions: avatar.poseQuaternions ? [...avatar.poseQuaternions] : null,
            weights: { ...avatar.blendWeights },
            gesture: avatar.gesture,
            clip: avatar.activeClip,
            frames: avatar.frameCount,
          });
          if (interruption && !interrupted && animationElapsed > milliseconds / 2) {
            interrupted = true;
            document.querySelector(interruption)?.click();
          }
          // Rendering can stall while the GPU compiles shaders. Measure the
          // actual animation clock so both actions have time to blend in.
          if ((animationElapsed < milliseconds || samples.length < 16) && now - started < 20000)
            requestAnimationFrame(sample);
          else resolve(samples);
        }
        requestAnimationFrame(sample);
      }),
    { milliseconds, interruption },
  );
}

function assertSmoothPose(samples) {
  assert.ok(
    samples.length >= 8,
    `Need enough rendered frames to observe an action: ${samples.length}`,
  );
  assert.ok(
    samples.every(
      (sample) => sample.rotation.length >= 12 && sample.rotation.every(Number.isFinite),
    ),
    'Observe actual finite head and arm transforms',
  );
  let largestStep = 0;
  let largestTravel = 0;
  const quaternionMetric = samples.every(
    (sample) =>
      sample.quaternions?.length >= 24 &&
      sample.quaternions.length % 4 === 0 &&
      sample.quaternions.every(Number.isFinite),
  );
  assert.ok(
    quaternionMetric,
    'Observe actual finite head, neck, and arm bone quaternion transforms',
  );
  const angularDistance = (a, b) => Math.max(...boneAngleDistances(a.quaternions, b.quaternions));
  for (let index = 1; index < samples.length; index++) {
    const previous = samples[index - 1];
    const current = samples[index];
    const step = angularDistance(current, previous);
    const interval = Math.max(0.001, (current.time - previous.time) / 1000);
    largestStep = Math.max(largestStep, step);
    largestTravel = Math.max(largestTravel, angularDistance(current, samples[0]));
    assert.ok(
      step < Math.min(0.8, 14 * interval + 0.12),
      `Abrupt avatar pose jump: ${step.toFixed(3)} radians in ${(interval * 1000).toFixed(0)}ms`,
    );
  }
  assert.ok(
    largestTravel > 0.12,
    `A dialogue choice must visibly move the avatar: ${largestTravel}`,
  );
  return {
    samples: samples.length,
    rotationMetric: 'quaternion-angle',
    largestStep,
    largestTravel,
  };
}

async function productionEntry() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  monitor(page, 'ordinary-visit');
  const requests = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  try {
    await check(
      'Ordinary visits defer 3D until the tour and keep diagnostics disabled',
      async () => {
        await page.goto(baseURL, { waitUntil: 'networkidle' });
        assert.equal(await page.locator('.avatar-canvas').count(), 0);
        assert.deepEqual(
          requests.filter((url) =>
            /three|AvatarStage|\.(?:glb|hdr)$|human-motion|photo-face/.test(url),
          ),
          [],
        );
        await page.getByRole('button', { name: 'Explore my work' }).click();
        await page.locator('.avatar-canvas[data-state="ready"]').waitFor({ timeout: 45000 });
        assert.equal(await page.evaluate(() => typeof window.__portfolioAvatar), 'undefined');
        await page.getByRole('button', { name: /Say hello/ }).click();
        assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
        assert.ok(requests.includes('/assets/avatar/sourav.glb'));
      },
    );
  } finally {
    await context.close();
  }
  const staticContext = await browser.newContext({ javaScriptEnabled: false });
  try {
    const staticPage = await staticContext.newPage();
    monitor(staticPage, 'no-javascript');
    await check(
      'Visitors without JavaScript can still reach the contact and project links',
      async () => {
        await staticPage.goto(baseURL);
        assert.equal(await staticPage.getByRole('heading', { name: 'Sourav Aggarwal' }).count(), 1);
        assert.equal(
          await staticPage.getByRole('link', { name: 'Contact me' }).getAttribute('href'),
          'mailto:souravagg01@gmail.com',
        );
        assert.equal(
          await staticPage.getByRole('link', { name: 'HarvAI' }).getAttribute('href'),
          'https://harvai.vercel.app/',
        );
      },
    );
  } finally {
    await staticContext.close();
  }
}

async function desktop() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(baseURL).origin,
  });
  const page = await context.newPage();
  monitor(page, 'desktop');
  try {
    await check('Desktop opening loads approved hoodie portrait', async () => {
      await visit(page);
      assert.match(await page.locator('h1').innerText(), /Sourav/);
      assert.match(await page.locator('.hero-portrait').getAttribute('alt'), /black hoodie/);
      assert.equal(
        report.environmentRequests.filter((request) => request.scenario === 'desktop').length,
        0,
        'The opening does not request an HDR environment before the tour',
      );
      const environment = await page.evaluate(() => window.__portfolioAvatar?.studio?.environment);
      if (environment !== undefined)
        assert.equal(
          environment,
          'not-requested',
          'The opening has not started environment preparation',
        );
      await noOverflow(page);
      assert.equal(
        await page
          .locator('.studio-background')
          .evaluate((element) => getComputedStyle(element).backgroundColor),
        'rgb(247, 246, 238)',
        'The opening uses the light chapter background',
      );
      await screenshot(page, 'live-opening.png');
    });

    await check(
      'Tour renders the supplied human avatar with its skeleton and local motion clips',
      async () => {
        await page.getByRole('button', { name: 'Explore my work' }).click();
        await chapter(page, 1);
        await page.waitForFunction(() => window.__portfolioAvatar?.loaded, undefined, {
          timeout: 45000,
        });
        const avatar = await avatarRenderDetails(page);
        assertRenderedAvatar(avatar, 1);
        assert.equal(await page.locator('.avatar-canvas').getAttribute('data-state'), 'ready');
        return avatar;
      },
    );

    await check('The avatar blinks and returns to an open-eyed expression', async () => {
      await page.waitForFunction(() => window.__portfolioAvatar?.blink > 0.25, null, {
        timeout: 15000,
      });
      const blinkStarted = await page.evaluate(() => window.__portfolioAvatar.animationTime);
      await page.waitForFunction(() => window.__portfolioAvatar?.blink === 0, null, {
        timeout: 5000,
      });
      const blinkFinished = await page.evaluate(() => window.__portfolioAvatar.animationTime);
      assert.ok(blinkFinished - blinkStarted > 0.3, 'The blink closes and reopens gradually');
      const sticker = await page.locator('.portrait-sticker').evaluate((element) => {
        const outer = element.getBoundingClientRect();
        const label = element.querySelector('span').getBoundingClientRect();
        return { outer: outer.toJSON(), label: label.toJSON() };
      });
      assert.ok(
        sticker.label.left >= sticker.outer.left && sticker.label.right <= sticker.outer.right,
      );
    });

    await check(
      'The tour loads its local HDR studio and renders physical skin with AO and restrained bloom',
      async () => {
        await page.waitForFunction(
          () => window.__portfolioAvatar?.studio?.environment === 'studio-small-09-1k-hdr',
          undefined,
          { timeout: 45000 },
        );
        const requests = report.environmentRequests.filter(
          (request) => request.scenario === 'desktop',
        );
        assert.ok(requests.length > 0, 'Entering the tour actually requests its lighting asset');
        assert.ok(
          requests.every(
            (request) =>
              new URL(request.url).pathname === studioHDRPath &&
              new URL(request.url).origin === new URL(baseURL).origin,
          ),
          'Lighting is loaded from the local studio HDR',
        );
        assert.ok(
          report.environmentResponses.some(
            (response) => response.scenario === 'desktop' && response.status === 200,
          ),
          'The local HDR request succeeds',
        );
        const avatar = await avatarRenderDetails(page);
        assertStudioRendering(avatar);
        return {
          rendererSettings: avatar.rendererSettings,
          studio: avatar.studio,
          materials: avatar.materials,
          effects: avatar.effects,
        };
      },
    );

    await check('The full-body guide fits between the Journey cards', async () => {
      await navigate(page, /Journey/, 2);
      await assertFullFigure(page);
      await screenshot(page, 'live-full-body.png');
      await navigate(page, /Work/, 1);
    });

    await check('Say hello changes dialogue and triggers an avatar gesture', async () => {
      const idle = await settledIdle(page);
      const before = await page.evaluate(() => window.__portfolioAvatar.gestureCount);
      await page.getByRole('button', { name: /Say hello/ }).click();
      await page.waitForFunction((count) => window.__portfolioAvatar.gestureCount > count, before);
      assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
      assert.equal(await page.evaluate(() => window.__portfolioAvatar.gesture), 'wave');
      await page.waitForFunction(
        () =>
          window.__portfolioAvatar.activeClip === 'Wave' &&
          window.__portfolioAvatar.blendWeights?.Wave > 0.85,
      );
      // Sample the open palm after both hands have had time to unfold,
      // using the animation clock so slow renders still reach the same pose.
      const lifting = await page.evaluate(() => window.__portfolioAvatar.animationTime);
      await page.waitForFunction(
        (start) => window.__portfolioAvatar.animationTime > start + 1.15,
        lifting,
      );
      const wave = await humanAnimationState(page);
      assertNormalizedWeights(wave.weights);
      assert.ok(
        wave.weights.Wave > idle.weights.Wave + 0.7,
        'The greeting activates its own Wave action',
      );
      const changes = boneAngleDistances(idle.quaternions, wave.quaternions);
      const armChange = Math.max(...changes.slice(2));
      assert.ok(
        armChange > 0.12,
        `The greeting must actually move arm bones away from idle: ${armChange}`,
      );
      assert.ok(changes[4] > 1 && changes[6] > 0.6, 'The free forearm and hand unfold');
      assert.ok(changes[7] > 0.8, 'The watch wrist turns with the greeting');
      await screenshot(page, 'live-greeting.png');
      return { idleWeights: idle.weights, waveWeights: wave.weights, armRotationChange: armChange };
    });

    await check('Pointer movement guides the human avatar head and neck', async () => {
      await page.waitForFunction(() => window.__portfolioAvatar.activeClip !== 'Wave', undefined, {
        timeout: 15000,
      });
      await page.mouse.move(80, 230);
      await page.waitForTimeout(900);
      const left = await page.evaluate(() => ({
        head: [...window.__portfolioAvatar.headRotation],
        neck: [...window.__portfolioAvatar.neckRotation],
      }));
      await page.mouse.move(1350, 230);
      await page.waitForTimeout(900);
      const right = await page.evaluate(() => ({
        head: [...window.__portfolioAvatar.headRotation],
        neck: [...window.__portfolioAvatar.neckRotation],
      }));
      assert.ok(
        Math.abs(right.head[1] - left.head[1]) > 0.06,
        `Head yaw should follow pointer: ${JSON.stringify({ left, right })}`,
      );
      assert.ok(
        Math.abs(right.neck[1] - left.neck[1]) > 0.015,
        `Neck direction should follow pointer: ${JSON.stringify({ left, right })}`,
      );
      await page.mouse.move(680, 360);
      await page.waitForTimeout(1200);
      await screenshot(page, 'live-work.png');
      return { left, right };
    });

    await check(
      'Human animation clips move actual bones and blend smoothly when interrupted',
      async () => {
        await page.getByRole('button', { name: /Say hello/ }).click();
        await page.waitForFunction(() => window.__portfolioAvatar.activeClip === 'Wave');
        const samples = await samplePose(page, 2400, '.project-tabs button:nth-child(2)');
        assert.ok(
          samples.some((sample) => sample.clip === 'Wave'),
          'Observe the human wave clip before the interruption',
        );
        assert.ok(
          samples.some((sample) => sample.clip === 'Idle_Talking_Loop'),
          'A project choice interrupts the wave with the talking clip',
        );
        const details = assertSmoothPose(samples);
        for (const sample of samples) assertNormalizedWeights(sample.weights);
        const wave = samples.find((sample) => sample.weights.Wave > 0.85);
        const talking = samples.findLast((sample) => sample.weights.Idle_Talking_Loop > 0.85);
        assert.ok(wave, 'The Wave mixer action gains its own effective weight');
        assert.ok(
          talking,
          'The talking mixer action gains its own effective weight after interruption',
        );
        assert.ok(
          talking.weights.Idle_Talking_Loop > wave.weights.Idle_Talking_Loop + 0.7,
          'The talking action replaces the wave rather than aliasing its mixer action',
        );
        const armChange = Math.max(
          ...boneAngleDistances(wave.quaternions, talking.quaternions).slice(2),
        );
        assert.ok(
          armChange > 0.12,
          `Wave and talking clips produce distinct actual arm poses: ${armChange}`,
        );
        assert.ok(
          samples.at(-1).frames > samples[0].frames,
          'The 3D renderer continues producing frames',
        );
        const idle = await settledIdle(page);
        assert.ok(
          idle.weights.Idle_Loop >= 0.95,
          'The avatar returns to its resting animation after the reaction',
        );
        await page.getByRole('button', { name: /Query Visualizer/ }).click();
        return {
          ...details,
          waveWeights: wave.weights,
          talkingWeights: talking.weights,
          settledIdleWeights: idle.weights,
          distinctArmPoseChange: armChange,
        };
      },
    );

    await check('SQL walkthrough changes sample rows and modal restores focus', async () => {
      const opener = page.getByRole('button', { name: 'See it work' });
      await showDetail(page, opener);
      const dialog = page.getByRole('dialog');
      assert.match(await dialog.innerText(), /A small example/);
      assert.equal(await dialog.locator('.query-table').first().locator('tbody tr').count(), 3);
      await dialog.getByRole('button', { name: 'JOIN', exact: true }).click();
      assert.equal(await dialog.locator('.query-table').first().locator('tbody tr').count(), 3);
      await dialog.getByRole('button', { name: 'WHERE', exact: true }).click();
      assert.equal(await dialog.locator('.query-table').first().locator('tbody tr').count(), 2);
      assert.doesNotMatch(await dialog.locator('.query-table').first().innerText(), /Reading list/);
      await dialog.getByRole('button', { name: 'SELECT', exact: true }).click();
      assert.equal(await dialog.locator('.query-table').first().locator('thead th').count(), 2);
      assert.equal(
        await dialog.getByRole('link', { name: 'Open live project' }).getAttribute('href'),
        'https://query-visualizer.vercel.app/',
      );
      await screenshot(page, 'live-sql-detail.png');
      await closeWithEscape(page, opener);
    });

    await check('Project stories and selections show the correct content and source', async () => {
      const story = page.getByRole('button', { name: 'How I built it' });
      await showDetail(page, story);
      assert.match(await page.getByRole('dialog').innerText(), /The question/);
      assert.match(
        await page.getByRole('dialog').innerText(),
        /SQL and ORM queries can hide expensive operations/,
      );
      await closeWithEscape(page, story);
      await page.getByRole('button', { name: /HarvAI/ }).click();
      assert.match(await page.locator('#work-title').innerText(), /One trusted record/);
      assert.equal(await page.locator('.project-tabs button').count(), 3);
      await page.waitForFunction(
        () => document.querySelector('.project-preview img')?.naturalWidth > 0,
      );
      await screenshot(page, 'live-harvai-work.png');
      await showDetail(page, story);
      assert.equal(
        await page.getByRole('dialog').getByRole('heading', { level: 2 }).innerText(),
        'HarvAI',
      );
      assert.match(await page.getByRole('dialog').innerText(), /maker–reviewer approval/);
      assert.equal(
        await page
          .getByRole('dialog')
          .getByRole('link', { name: 'Open live project' })
          .getAttribute('href'),
        'https://harvai.vercel.app/',
      );
      assert.equal(
        await page.getByRole('dialog').getByRole('link', { name: 'View source on GitHub' }).count(),
        0,
      );
      await closeWithEscape(page, story);
      const harvaiDemo = page.getByRole('button', { name: 'See it work' });
      await showDetail(page, harvaiDemo);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Verify/ })
        .click();
      assert.match(
        await page.getByRole('dialog').getByRole('status').innerText(),
        /Compare the returned signed copy/,
      );
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Publish/ })
        .click();
      assert.match(
        await page.getByRole('dialog').getByRole('status').innerText(),
        /one active canonical record/,
      );
      await screenshot(page, 'live-harvai-detail.png');
      await closeWithEscape(page, harvaiDemo);
      await page.getByRole('button', { name: /Aplavankula/ }).click();
      await showDetail(page, page.getByRole('button', { name: 'See it work' }));
      assert.equal(
        await page.getByRole('dialog').getByRole('link', { name: 'Open live project' }).count(),
        0,
      );
      assert.match(
        await page
          .getByRole('dialog')
          .getByRole('link', { name: 'View source on GitHub' })
          .getAttribute('href'),
        /FMA-SIH/,
      );
      await page.getByRole('button', { name: 'Close detail' }).click();
    });

    await check('Career choices and lesson prompts update the conversation', async () => {
      await navigate(page, /Journey/, 2);
      await page.getByRole('button', { name: 'Kshipta', exact: true }).click();
      assert.match(await page.locator('.career-detail').innerText(), /Jun 2021 - Sept 2022/i);
      assert.equal(await page.locator('.dialogue p').count(), 0, 'No unsolicited guide copy');
      await page.getByRole('button', { name: 'What did you learn?' }).click();
      assert.match(await page.locator('.dialogue p').innerText(), /End-to-end work/);
      await page.getByRole('button', { name: 'Electrade', exact: true }).click();
      await page.getByRole('button', { name: 'What did you learn?' }).click();
      assert.match(
        await page.locator('.dialogue p').innerText(),
        /customer journeys, internal operations/,
      );
      await page.waitForTimeout(1000);
      await screenshot(page, 'live-journey.png');
    });

    await check('Contact links and clipboard copy are usable', async () => {
      await navigate(page, /What's next/, 4);
      const panel = page.locator('.contact-panel');
      assert.equal(
        await panel.getByRole('link', { name: "Let's talk" }).getAttribute('href'),
        'mailto:souravagg01@gmail.com',
      );
      assert.equal(
        await panel.getByRole('link', { name: 'GitHub' }).getAttribute('href'),
        'https://github.com/100RAV-AGGARWAL',
      );
      assert.equal(
        await panel.getByRole('link', { name: 'LinkedIn' }).getAttribute('href'),
        'https://www.linkedin.com/in/sourav-aggarwal/',
      );
      assert.equal(
        await panel.getByRole('link', { name: /sum/ }).getAttribute('href'),
        '/assets/resume/sourav-aggarwal-resume-2026-06-23.pdf',
      );
      await page.getByRole('button', { name: 'Copy email', exact: true }).click();
      await page.getByRole('button', { name: /Email copied/ }).waitFor();
      assert.equal(
        await page.evaluate(() => navigator.clipboard.readText()),
        'souravagg01@gmail.com',
      );
      await screenshot(page, 'live-contact.png');
    });

    await check('Chapter menu closes on Escape and playback controls toggle', async () => {
      const menu = page.getByRole('button', { name: 'Chapters', exact: true });
      await menu.click();
      assert.equal(await menu.getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await menu.getAttribute('aria-expanded'), 'false');
      assert.equal(await menu.evaluate((element) => document.activeElement === element), true);
      await menu.click();
      await page.locator('#contact-title').click();
      assert.equal(
        await menu.getAttribute('aria-expanded'),
        'false',
        'Clicking outside dismisses the chapter menu',
      );
      const sound = page.getByRole('button', { name: 'Enable ambient sound', exact: true });
      await sound.click();
      await page.getByRole('button', { name: 'Mute ambient sound', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Mute ambient sound', exact: true }).click();
      assert.equal(
        await page
          .getByRole('button', { name: 'Enable ambient sound', exact: true })
          .getAttribute('aria-pressed'),
        'false',
      );
      await page.getByRole('button', { name: 'Pause ambient motion' }).click();
      await page.waitForFunction(() => window.__portfolioAvatar?.paused === true);
      assert.equal(
        await page
          .getByRole('button', { name: 'Resume ambient motion' })
          .getAttribute('aria-pressed'),
        'true',
      );
      const paused = await page.evaluate(() => ({
        pose: [...window.__portfolioAvatar.poseRotation],
        quaternions: [...window.__portfolioAvatar.poseQuaternions],
        head: [...window.__portfolioAvatar.headRotation],
        neck: [...window.__portfolioAvatar.neckRotation],
      }));
      await page.mouse.move(30, 170);
      await page.waitForTimeout(500);
      await page.mouse.move(1380, 500);
      await page.waitForTimeout(500);
      const still = await page.evaluate(() => ({
        pose: [...window.__portfolioAvatar.poseRotation],
        quaternions: [...window.__portfolioAvatar.poseQuaternions],
        head: [...window.__portfolioAvatar.headRotation],
        neck: [...window.__portfolioAvatar.neckRotation],
      }));
      assert.deepEqual(
        still,
        paused,
        'Manual pause freezes the current human pose and pointer following',
      );
      await page.getByRole('button', { name: 'Resume ambient motion' }).click();
      await page.waitForFunction(() => window.__portfolioAvatar?.paused === false);
    });

    await check('Chapter links support direct entry and browser history', async () => {
      await page.evaluate(() => {
        window.__chapterTransitions = [];
        window.__chapterObserver = new MutationObserver(() =>
          window.__chapterTransitions.push(document.querySelector('.experience').dataset.chapter),
        );
        window.__chapterObserver.observe(document.querySelector('.experience'), {
          attributes: true,
          attributeFilter: ['data-chapter'],
        });
      });
      await navigate(page, /Work/, 1);
      const transitions = await page.evaluate(() => {
        window.__chapterObserver.disconnect();
        return window.__chapterTransitions;
      });
      assert.equal(transitions.at(-1), '1', 'Smooth navigation reaches its destination');
      assert.ok(
        transitions.every(
          (value, index) => index === 0 || Number(value) < Number(transitions[index - 1]),
        ),
        'Chapters progress in scroll order',
      );
      assert.equal(new URL(page.url()).pathname, '/work');
      await navigate(page, /Journey/, 2);
      assert.equal(new URL(page.url()).pathname, '/journey');
      await page.goBack();
      await chapter(page, 1);
      assert.equal(new URL(page.url()).pathname, '/work');
      await page.goto(`${baseURL}/journey?diagnostics=1`, { waitUntil: 'networkidle' });
      await chapter(page, 2);
      assert.equal(await page.locator('#journey-title').isVisible(), true);
      assert.equal(new URL(page.url()).search, '?diagnostics=1');
      await page.reload({ waitUntil: 'networkidle' });
      await chapter(page, 2);
      assert.equal(new URL(page.url()).pathname, '/journey');
      await page.waitForFunction(() => window.__portfolioAvatar?.loaded);
      await noOverflow(page);
    });
  } finally {
    await context.close();
  }
}

async function mobile() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  monitor(page, 'mobile');
  try {
    await check('Mobile opening and human avatar fit a 390px high-DPI screen', async () => {
      await visit(page);
      await noOverflow(page);
      const [heading, portrait, action] = await Promise.all([
        page.locator('#hello-title').boundingBox(),
        page.locator('.hello-portrait-frame').boundingBox(),
        page.getByRole('button', { name: 'Explore my work' }).boundingBox(),
      ]);
      assert.ok(heading.y + heading.height <= portrait.y, 'The heading clears the portrait');
      assert.ok(portrait.y + portrait.height <= action.y, 'The portrait clears the main action');
      await screenshot(page, 'live-mobile-opening.png');
      await page.getByRole('button', { name: 'Explore my work' }).tap();
      await chapter(page, 1);
      await page.waitForFunction(() => window.__portfolioAvatar?.loaded, undefined, {
        timeout: 45000,
      });
      await noOverflow(page);
      const avatar = await avatarRenderDetails(page);
      assertRenderedAvatar(avatar, 2);
      await screenshot(page, 'live-mobile.png');
      return avatar;
    });

    await check('Mobile project actions are reachable through the internal panel', async () => {
      const panel = page.locator('.project-panel');
      const dimensions = await panel.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      }));
      assert.ok(dimensions.clientHeight > 0, 'Mobile project panel has usable space');
      const opener = page.getByRole('button', { name: 'See it work' });
      await opener.scrollIntoViewIfNeeded();
      await opener.tap();
      await page.getByRole('dialog').waitFor({ state: 'visible' });
      await page.getByRole('dialog').getByRole('button', { name: 'WHERE', exact: true }).tap();
      assert.equal(
        await page.getByRole('dialog').locator('.query-table').first().locator('tbody tr').count(),
        2,
      );
      await noOverflow(page);
      await page.getByRole('button', { name: 'Close detail' }).tap();
      await page.getByRole('button', { name: /Say hello/ }).tap();
      assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
      const harvaiTab = page.getByRole('button', { name: /HarvAI/ });
      await harvaiTab.scrollIntoViewIfNeeded();
      await harvaiTab.tap();
      await noOverflow(page);
      await screenshot(page, 'live-harvai-mobile.png');
      await opener.scrollIntoViewIfNeeded();
      await opener.tap();
      const lifecycle = page.getByRole('dialog');
      await lifecycle.getByRole('button', { name: /Publish/ }).tap();
      assert.match(await lifecycle.getByRole('status').innerText(), /one active canonical record/);
      assert.equal(
        await lifecycle.getByRole('link', { name: 'Open live project' }).getAttribute('href'),
        'https://harvai.vercel.app/',
      );
      await noOverflow(page);
      await screenshot(page, 'live-harvai-mobile-detail.png');
      await page.getByRole('button', { name: 'Close detail' }).tap();
      return dimensions;
    });

    await check('Mobile career and contact choices remain reachable', async () => {
      await navigate(page, /Journey/, 2);
      await assertFullFigure(page);
      const career = page.getByRole('button', { name: 'Electrade', exact: true });
      await career.scrollIntoViewIfNeeded();
      await career.tap();
      const lesson = page.getByRole('button', { name: 'What did you learn?' });
      await lesson.scrollIntoViewIfNeeded();
      await lesson.tap();
      assert.match(await page.locator('.dialogue p').innerText(), /customer journeys/);
      await noOverflow(page);
      await screenshot(page, 'live-mobile-journey.png');
      await navigate(page, /What's next/, 4);
      const github = page.locator('.contact-panel').getByRole('link', { name: 'GitHub' });
      await github.scrollIntoViewIfNeeded();
      assert.equal(await github.isVisible(), true);
      assert.match(await github.getAttribute('href'), /100RAV-AGGARWAL/);
      await noOverflow(page);
      const menu = page.getByRole('button', { name: 'Chapters', exact: true });
      await menu.tap();
      await page.locator('#chapter-menu').getByRole('button', { name: /Hello/ }).tap();
      await chapter(page, 0);
    });
  } finally {
    await context.close();
  }
}

async function reducedMotion() {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  monitor(page, 'reduced-motion');
  try {
    await check('Reduced motion keeps the avatar still and choices available', async () => {
      await visit(page);
      assert.equal(
        await page
          .locator('.experience')
          .evaluate((element) => element.classList.contains('reduced-motion')),
        true,
      );
      await page.getByRole('button', { name: 'Explore my work' }).click();
      await chapter(page, 1);
      await page.waitForFunction(
        () => window.__portfolioAvatar?.loaded && window.__portfolioAvatar?.reducedMotion,
      );
      await page.waitForTimeout(3200);
      assert.equal(await page.evaluate(() => window.__portfolioAvatar.blink), 0);
      await page.mouse.move(80, 150);
      await page.waitForTimeout(300);
      const left = await page.evaluate(() => ({
        head: [...window.__portfolioAvatar.headRotation],
        neck: [...window.__portfolioAvatar.neckRotation],
        pose: [...window.__portfolioAvatar.poseRotation],
        quaternions: [...window.__portfolioAvatar.poseQuaternions],
      }));
      await page.mouse.move(1200, 600);
      await page.waitForTimeout(300);
      const right = await page.evaluate(() => ({
        head: [...window.__portfolioAvatar.headRotation],
        neck: [...window.__portfolioAvatar.neckRotation],
        pose: [...window.__portfolioAvatar.poseRotation],
        quaternions: [...window.__portfolioAvatar.poseQuaternions],
      }));
      assert.deepEqual(
        right,
        left,
        'Reduced motion suppresses idle and pointer-following movement',
      );
      await page.getByRole('button', { name: /Say hello/ }).click();
      assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
      await projectActionsClearDialogue(page);
      await showDetail(page, page.getByRole('button', { name: 'How I built it' }));
      await page.getByRole('button', { name: 'Close detail' }).click();
      await screenshot(page, 'live-reduced-motion.png');
    });
  } finally {
    await context.close();
  }
}

async function shortPhone() {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  monitor(page, 'short-phone');
  try {
    await check('A 320px short phone keeps project and career actions reachable', async () => {
      await visit(page);
      await noOverflow(page);
      await page.getByRole('button', { name: 'Explore my work' }).tap();
      await chapter(page, 1);
      const demo = page.getByRole('button', { name: 'See it work' });
      await demo.scrollIntoViewIfNeeded();
      await demo.tap();
      await page.getByRole('dialog').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Close detail' }).tap();
      await navigate(page, /Journey/, 2);
      const career = page.getByRole('button', { name: 'Electrade', exact: true });
      await career.scrollIntoViewIfNeeded();
      await career.tap();
      const lesson = page.getByRole('button', { name: 'What did you learn?' });
      await lesson.scrollIntoViewIfNeeded();
      await lesson.tap();
      assert.match(await page.locator('.dialogue p').innerText(), /customer journeys/);
      await noOverflow(page);
      await screenshot(page, 'live-short-phone.png');
      await navigate(page, /What's next/, 4);
      const contact = page.locator('.contact-panel').getByRole('link', { name: "Let's talk" });
      await contact.scrollIntoViewIfNeeded();
      await contact.click({ trial: true });
      await noOverflow(page);
    });
  } finally {
    await context.close();
  }
}

async function missingGuideAsset(file) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const asset = '/assets/avatar/' + file;
  monitor(page, file, { expectedHttpFailures: [asset] });
  await page.route('**' + asset, (route) => route.fulfill({ status: 503, body: '' }));
  try {
    await check('The matching fallback and project controls work without ' + file, async () => {
      await visit(page);
      await page.getByRole('button', { name: 'Explore my work' }).click();
      await chapter(page, 1);
      const guide = page.locator('.avatar-fallback');
      await guide.waitFor({ state: 'visible' });
      await guide.evaluate((el) => el.decode());
      assert.match(await guide.getAttribute('alt'), /silver watch/);
      assert.ok(report.expectedAssetFailures.some((failure) => failure.scenario === file));
      await page.getByRole('button', { name: /Say hello/ }).click();
      assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
      const opener = page.getByRole('button', { name: 'How I built it' });
      await showDetail(page, opener);
      await closeWithEscape(page, opener);
      await navigate(page, /Journey/, 2);
      assert.equal(await guide.evaluate((el) => getComputedStyle(el).maskImage), 'none');
      await noOverflow(page);
    });
  } finally {
    await context.close();
  }
}

async function noHDR() {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  monitor(page, 'no-hdr', { expectedHttpFailures: [studioHDRPath] });
  await page.route(`**${studioHDRPath}`, (route) =>
    route.fulfill({ status: 503, contentType: 'application/octet-stream', body: '' }),
  );
  try {
    await check(
      'An unavailable HDR falls back to local generated lighting while the 3D avatar and stories keep working',
      async () => {
        await visit(page);
        assert.equal(
          report.environmentRequests.filter((request) => request.scenario === 'no-hdr').length,
          0,
          'The failed HDR is still deferred until the tour',
        );
        await page.getByRole('button', { name: 'Explore my work' }).click();
        await chapter(page, 1);
        await page.waitForFunction(
          () =>
            window.__portfolioAvatar?.loaded &&
            window.__portfolioAvatar.studio?.environment === 'generated-room-fallback',
          undefined,
          { timeout: 45000 },
        );
        assert.ok(
          report.expectedAssetFailures.some(
            (failure) =>
              failure.scenario === 'no-hdr' && new URL(failure.url).pathname === studioHDRPath,
          ),
          'The test actually injects the HDR HTTP failure',
        );
        const avatar = await avatarRenderDetails(page);
        assertRenderedAvatar(avatar, 1);
        assertStudioRendering(avatar);
        assert.equal(await page.locator('.avatar-canvas').getAttribute('data-state'), 'ready');
        assert.equal(
          await page.locator('.avatar-fallback').count(),
          0,
          'Optional lighting failure keeps the real 3D avatar available',
        );
        await page.waitForFunction(
          (frames) => window.__portfolioAvatar.frameCount > frames + 2,
          avatar.frameCount,
        );
        const idle = await settledIdle(page);
        await page.getByRole('button', { name: /Say hello/ }).click();
        await page.waitForFunction(() => window.__portfolioAvatar.blendWeights?.Wave > 0.85);
        await page.waitForTimeout(200);
        const wave = await humanAnimationState(page);
        assertNormalizedWeights(wave.weights);
        const armChange = Math.max(
          ...boneAngleDistances(idle.quaternions, wave.quaternions).slice(2),
        );
        assert.ok(
          armChange > 0.12,
          'The human avatar still animates with generated fallback lighting',
        );
        assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
        await screenshot(page, 'live-hdr-fallback.png');
        const opener = page.getByRole('button', { name: 'How I built it' });
        await showDetail(page, opener);
        assert.match(await page.getByRole('dialog').innerText(), /SQL Query Visualizer/);
        await closeWithEscape(page, opener);
        await noOverflow(page);
        return { studio: avatar.studio, effects: avatar.effects, armRotationChange: armChange };
      },
    );
  } finally {
    await context.close();
  }
}

async function noWebGL() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (/webgl/i.test(type)) return null;
      return getContext.call(this, type, ...args);
    };
  });
  const page = await context.newPage();
  monitor(page, 'no-webgl');
  try {
    await check('No-WebGL fallback keeps stories and contact navigation usable', async () => {
      await visit(page);
      await page.getByRole('button', { name: 'Explore my work' }).click();
      await chapter(page, 1);
      await page.locator('.avatar-fallback').waitFor({ state: 'visible' });
      await page.waitForFunction(
        () => document.querySelector('.avatar-fallback')?.naturalWidth > 0,
      );
      assert.equal(await page.locator('.avatar-canvas').getAttribute('data-state'), 'error');
      await page.getByRole('button', { name: /Say hello/ }).click();
      assert.match(await page.locator('.dialogue p').innerText(), /Good to have you here/);
      await projectActionsClearDialogue(page);
      const opener = page.getByRole('button', { name: 'How I built it' });
      await showDetail(page, opener);
      assert.match(await page.getByRole('dialog').innerText(), /SQL Query Visualizer/);
      await closeWithEscape(page, opener);
      await screenshot(page, 'live-fallback.png');
      await navigate(page, /What's next/, 4);
      assert.equal(
        await page
          .locator('.contact-panel')
          .getByRole('link', { name: "Let's talk" })
          .getAttribute('href'),
        'mailto:souravagg01@gmail.com',
      );
      await noOverflow(page);
    });
  } finally {
    await context.close();
  }
}

let failed = false;
try {
  for (const scenario of [
    productionEntry,
    desktop,
    mobile,
    shortPhone,
    reducedMotion,
    () => missingGuideAsset('sourav.glb'),
    () => missingGuideAsset('human-motion.json'),
    noHDR,
    noWebGL,
  ]) {
    try {
      await scenario();
    } catch {
      failed = true;
    }
  }
  await check(
    'The guide uses embedded charts and keeps source photos and references private',
    async () => {
      assert.deepEqual(report.obsoleteTextureRequests, []);
      assert.deepEqual(report.sourcePhotoRequests, []);
    },
  ).catch(() => {
    failed = true;
  });
  await check('No unexpected browser exceptions or failed asset requests', async () => {
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.httpErrors, []);
    assert.deepEqual(report.requestFailures, []);
    assert.ok(
      report.modelRequests.length > 0,
      'The supplied personal avatar GLB is actually requested',
    );
    assert.ok(
      report.modelRequests.every(
        (request) => new URL(request.url).pathname === '/assets/avatar/sourav.glb',
      ),
      'Only the supplied personal avatar model is loaded',
    );
    assert.ok(
      report.motionRequests.length > 0,
      'The local human motion library is actually requested',
    );
    assert.ok(
      report.motionRequests.every(
        (request) => new URL(request.url).pathname === '/assets/avatar/human-motion.json',
      ),
      'Only the local human motion library is loaded',
    );
    assert.ok(
      report.environmentRequests.length > 0,
      'The local studio HDR is actually requested during the tour',
    );
    assert.ok(
      report.environmentRequests.every(
        (request) => new URL(request.url).pathname === studioHDRPath,
      ),
      'Only the local studio lighting asset is loaded',
    );
    assert.deepEqual(
      report.externalRuntimeRequests,
      [],
      'The supplied avatar, local motion clips, studio lighting, and portfolio run without external runtime services',
    );
  }).catch(() => {
    failed = true;
  });
} finally {
  await browser.close();
  report.status = failed ? 'failed' : 'passed';
  report.summary = {
    passed: report.checks.filter((item) => item.status === 'passed').length,
    failed: report.checks.filter((item) => item.status === 'failed').length,
  };
  await writeFile(
    path.join(artifacts, 'verification-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      status: report.status,
      ...report.summary,
      report: 'test-results/verification-report.json',
    }),
  );
}
if (failed) process.exitCode = 1;
