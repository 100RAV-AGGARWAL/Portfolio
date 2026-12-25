import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../../tests/browser/launch.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const option = (key, fallback) => (args.includes(key) ? args[args.indexOf(key) + 1] : fallback);
const model = path.resolve(root, option('--model', 'public/assets/avatar/sourav.glb'));
const label = option('--label', 'candidate');
if (!/^[a-z0-9-]+$/i.test(label)) throw new Error('Use a simple capture label');
const directory = path.join(root, 'private/avatar-reconstruction/candidates', label);
await mkdir(directory, { recursive: true });
const bytes = await readFile(model);
const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(60000);
  await page.route('**/assets/avatar/sourav.glb', (route) =>
    route.fulfill({ body: bytes, contentType: 'model/gltf-binary' }),
  );
  await page.goto(`${process.env.BASE_URL || 'http://127.0.0.1:5174'}/work?diagnostics=1`, {
    waitUntil: 'networkidle',
  });
  await page.waitForFunction(
    () =>
      window.__portfolioAvatar?.loaded &&
      window.__portfolioAvatar.studio.environment === 'studio-small-09-1k-hdr',
  );
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(directory, 'portfolio.png') });
  await page.screenshot({
    path: path.join(directory, 'portfolio-face.png'),
    clip: { x: 210, y: 60, width: 370, height: 440 },
  });
  // A calibrated, unposed front view is used to establish mesh correspondences.
  // The actual portfolio camera above remains the visual acceptance criterion.
  const captures = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { loadHumanAvatar } = await import('/src/features/avatar/human-avatar.js');
    const { configureRenderer, createStudio } = await import('/src/features/avatar/studio.js');
    const { createAvatarPost } = await import('/src/features/avatar/post-processing.js');
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(1200, 1200, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor('#24271f');
    configureRenderer(renderer);
    const scene = new THREE.Scene();
    const studio = createStudio(renderer, scene);
    const avatar = await loadHumanAvatar({ maxAnisotropy: 8, diagnostics: true });
    avatar.group.traverse((object) => {
      if (object.isSkinnedMesh) object.skeleton.pose();
      if (object.morphTargetInfluences) object.morphTargetInfluences.fill(0);
    });
    scene.add(avatar.group);
    await studio.loadEnvironment();
    const span = 0.34,
      centerY = 1.685;
    const camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 10);
    camera.position.set(0, centerY, 4);
    camera.lookAt(0, centerY, 0);
    camera.updateProjectionMatrix();
    scene.updateMatrixWorld(true);
    renderer.render(scene, camera);
    const front = canvas.toDataURL('image/png');
    const body = avatar.group.getObjectByName('avaturn_body');
    const position = body.geometry.attributes.position;
    const vector = new THREE.Vector3();
    const projected = [];
    for (let index = 0; index < position.count; index++) {
      body.getVertexPosition(index, vector).applyMatrix4(body.matrixWorld).project(camera);
      projected.push([(vector.x + 1) * 600, (1 - vector.y) * 600, vector.z]);
    }
    const views = { front };
    if (body.morphTargetDictionary?.referenceSmile !== undefined) {
      body.morphTargetInfluences[body.morphTargetDictionary.referenceSmile] = 1;
      renderer.render(scene, camera);
      views['front-smile'] = canvas.toDataURL('image/png');
      body.morphTargetInfluences.fill(0);
    }
    for (const [name, angle] of [
      ['left', -0.5],
      ['right', 0.5],
    ]) {
      camera.position.set(Math.sin(angle) * 4, centerY, Math.cos(angle) * 4);
      camera.lookAt(0, centerY, 0);
      renderer.render(scene, camera);
      views[name] = canvas.toDataURL('image/png');
    }
    // The same transparent, head-to-shoes render supports both CSS crops.
    const width = 800,
      height = 1850;
    renderer.setSize(width, height, false);
    renderer.setClearColor(0, 0);
    const viewHeight = 1.85,
      viewWidth = (viewHeight * width) / height;
    Object.assign(camera, {
      left: -viewWidth / 2,
      right: viewWidth / 2,
      top: viewHeight / 2,
      bottom: -viewHeight / 2,
    });
    camera.position.set(0, 0.915, 6);
    camera.lookAt(0, 0.915, 0);
    camera.updateProjectionMatrix();
    if (body.morphTargetDictionary?.referenceSmile !== undefined)
      body.morphTargetInfluences[body.morphTargetDictionary.referenceSmile] = 1;
    avatar.update({ immediate: true, reducedMotion: true, gesture: { name: 'nod', id: 1 } });
    const post = createAvatarPost(renderer, scene, camera, { effects: 'all' });
    post.setSize(width, height);
    post.render();
    views.fallback = canvas.toDataURL('image/png');
    post.dispose();
    const result = {
      views,
      calibration: { span, centerY, size: 1200, projected, metadata: avatar.metadata },
    };
    avatar.dispose();
    studio.dispose();
    renderer.dispose();
    return result;
  });
  for (const [name, uri] of Object.entries(captures.views))
    await writeFile(path.join(directory, `${name}.png`), Buffer.from(uri.split(',')[1], 'base64'));
  await writeFile(path.join(directory, 'calibration.json'), JSON.stringify(captures.calibration));
  console.log(`Captured actual portfolio and calibrated front/angled views: ${directory}`);
} finally {
  await browser.close();
}
