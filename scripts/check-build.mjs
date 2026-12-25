import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { avatarAsset } from '../src/data/avatar.js';
import { contact, projects } from '../src/data/portfolio.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.join(root, 'dist');
async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) => {
        const location = path.join(directory, entry.name);
        return entry.isDirectory() ? files(location) : location;
      }),
    )
  ).flat();
}

const output = await files(dist);
for (const filename of output) {
  const relative = path.relative(dist, filename).replaceAll('\\', '/');
  assert.ok(
    /^(?:index\.html|favicon\.svg|assets\/|licenses\/|\.vite\/manifest\.json)/.test(relative),
    `Unexpected deployment file: ${relative}`,
  );
  assert.ok(
    !/\.(?:heic|heif|py|pptx|map)$/i.test(filename),
    `Private or development file leaked: ${relative}`,
  );
}
const assets = [
  'opening-hoodie.png',
  'guide-fallback.png',
  'avatar/sourav.glb',
  'avatar/human-motion.json',
  'environment/studio-small-09-1k.hdr',
  contact.resume.replace('/assets/', ''),
  ...projects.map((project) => project.screenshot.replace('/assets/', '')),
];
for (const asset of assets)
  assert.ok(
    (await stat(path.join(dist, 'assets', asset))).size > 0,
    `Missing runtime asset: ${asset}`,
  );
const model = await readFile(path.join(dist, 'assets/avatar/sourav.glb'));
assert.equal(avatarAsset.url, '/assets/avatar/sourav.glb', 'Check the deployed avatar URL');
assert.match(avatarAsset.sha256, /^[a-f0-9]{64}$/, 'Record the validated avatar SHA-256');
assert.notEqual(
  avatarAsset.sha256,
  avatarAsset.originalSha256,
  'The production avatar must contain the validated asset edits',
);
assert.equal(
  createHash('sha256').update(model).digest('hex'),
  avatarAsset.sha256,
  'The deployed avatar must match the validated asset revision',
);
assert.ok(model.length >= 28, 'Avatar GLB is truncated');
assert.equal(model.toString('ascii', 0, 4), 'glTF', 'Avatar must be a GLB');
assert.equal(model.readUInt32LE(4), 2, 'Avatar must use GLB version 2');
assert.equal(model.readUInt32LE(8), model.length, 'Avatar GLB length must match its header');
let avatarDocument;
let binaryBytes;
for (let offset = 12; offset < model.length;) {
  assert.ok(offset + 8 <= model.length, 'Avatar has a truncated GLB chunk header');
  const length = model.readUInt32LE(offset);
  const kind = model.readUInt32LE(offset + 4);
  assert.equal(length % 4, 0, 'GLB chunks must be aligned to four bytes');
  assert.ok(offset + 8 + length <= model.length, 'Avatar GLB chunk exceeds the file');
  if (offset === 12) assert.equal(kind, 0x4e4f534a, 'GLB JSON must be its first chunk');
  if (kind === 0x4e4f534a) {
    assert.equal(avatarDocument, undefined, 'Avatar must have one JSON chunk');
    avatarDocument = JSON.parse(model.toString('utf8', offset + 8, offset + 8 + length));
  } else if (kind === 0x004e4942) {
    assert.equal(binaryBytes, undefined, 'Avatar must have one binary chunk');
    binaryBytes = length;
  }
  offset += 8 + length;
}
assert.equal(avatarDocument?.asset?.version, '2.0', 'Avatar must contain glTF 2.0 data');
assert.equal(avatarDocument.buffers?.length, 1, 'Avatar must use one embedded buffer');
assert.equal(avatarDocument.buffers[0].uri, undefined, 'Avatar buffer must be embedded');
assert.ok(
  Number.isInteger(binaryBytes) &&
    avatarDocument.buffers[0].byteLength <= binaryBytes &&
    avatarDocument.buffers[0].byteLength > binaryBytes - 4,
  'Avatar binary buffer length must agree with its GLB chunk',
);
assert.equal(avatarDocument.asset.extras.guide.revision, avatarAsset.revision);
assert.equal(avatarDocument.asset.extras.guide.pose, 'folded-arms');
assert.ok(avatarDocument.images.every((image) => image.bufferView !== undefined && !image.uri));
for (const part of [
  'Quiff',
  'Blink lids',
  'Tee',
  'Bracelet',
  'Forearms',
  'Chinos',
  'Trainers',
  'Soles',
  'Laces',
  'Treads',
])
  assert.ok(
    avatarDocument.meshes.some(({ name }) => name === part),
    'Missing guide mesh ' + part,
  );
const blinkMesh = avatarDocument.meshes.find(({ name }) => name === 'Blink lids');
assert.ok(
  blinkMesh?.extras?.targetNames?.includes('blink'),
  'The avatar must include blink geometry',
);
const bodyMeshes = avatarDocument.meshes.filter((mesh) => mesh.name === 'avaturn_body');
assert.equal(bodyMeshes.length, 1, 'Avatar must retain the animated body mesh');
const body = bodyMeshes[0];
assert.equal(avatarAsset.smileMorph, 'referenceSmile', 'Use the reviewed smile morph');
const smileIndex = body.extras?.targetNames?.indexOf(avatarAsset.smileMorph) ?? -1;
assert.ok(smileIndex >= 0, 'The smile must be authored in the GLB');
for (const primitive of body.primitives) {
  const basePosition = avatarDocument.accessors[primitive.attributes.POSITION];
  const smile = primitive.targets?.[smileIndex];
  assert.ok(smile, 'Every body primitive needs the named smile target');
  for (const semantic of ['POSITION', 'NORMAL']) {
    assert.ok(Number.isInteger(smile[semantic]), `Smile needs ${semantic} deltas`);
    const accessor = avatarDocument.accessors[smile[semantic]];
    assert.ok(accessor, `Smile ${semantic} accessor is missing`);
    assert.equal(accessor.type, 'VEC3', `Smile ${semantic} must contain three components`);
    assert.equal(accessor.componentType, 5126, `Smile ${semantic} must use float components`);
    assert.equal(accessor.count, basePosition.count, `Smile ${semantic} vertex count changed`);
    const view = avatarDocument.bufferViews[accessor.bufferView];
    assert.ok(view, `Smile ${semantic} buffer view is missing`);
    assert.equal(view.buffer, 0, `Smile ${semantic} must use the embedded buffer`);
    const required =
      (accessor.byteOffset || 0) + (accessor.count - 1) * (view.byteStride || 12) + 12;
    assert.ok(required <= view.byteLength, `Smile ${semantic} exceeds its buffer view`);
    assert.ok(
      (view.byteOffset || 0) + view.byteLength <= avatarDocument.buffers[0].byteLength,
      `Smile ${semantic} exceeds the embedded buffer`,
    );
  }
}
// Keep the original backup private, including copies with different filenames.
const publicFiles = await files(path.join(root, 'public'));
await Promise.all(
  [...publicFiles, ...output]
    .filter((filename) => /\.glb$/i.test(filename))
    .map(async (filename) => {
      const digest = createHash('sha256')
        .update(await readFile(filename))
        .digest('hex');
      assert.notEqual(
        digest,
        avatarAsset.originalSha256,
        `Original avatar backup must stay private: ${path.relative(root, filename)}`,
      );
    }),
);

const manifest = JSON.parse(await readFile(path.join(dist, '.vite/manifest.json'), 'utf8'));
const initial = new Set();
function visit(key) {
  if (initial.has(key)) return;
  initial.add(key);
  for (const dependency of manifest[key].imports || []) visit(dependency);
}
visit('index.html');
let initialGzip = 0;
for (const key of initial) {
  assert.ok(
    !/three|AvatarStage|TechnologyBalls/i.test(manifest[key].file),
    '3D and physics code must stay outside the initial JavaScript graph',
  );
  initialGzip += gzipSync(await readFile(path.join(dist, manifest[key].file))).length;
}
assert.ok(initialGzip < 150 * 1024, `Initial JavaScript exceeds 150 KiB gzip: ${initialGzip}`);
assert.ok(
  Object.values(manifest).some(
    (chunk) => chunk.isDynamicEntry && chunk.src?.endsWith('AvatarStage.jsx'),
  ),
  'The avatar must remain a lazy entry',
);
assert.ok(
  Object.values(manifest).some(
    (chunk) => chunk.isDynamicEntry && chunk.src?.endsWith('TechnologyBalls.jsx'),
  ),
  'The technology ball simulation must remain a lazy entry',
);

// Detect orphaned JS/JSX modules rather than allowing obsolete source copies to accumulate.
const graph = await build({
  absWorkingDir: root,
  entryPoints: ['src/main.jsx'],
  bundle: true,
  write: false,
  metafile: true,
  packages: 'external',
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});
const reachable = new Set(
  Object.keys(graph.metafile.inputs).map((filename) => path.resolve(root, filename)),
);
const orphaned = (await files(path.join(root, 'src'))).filter(
  (filename) => /\.(?:js|jsx)$/.test(filename) && !reachable.has(filename),
);
assert.deepEqual(
  orphaned.map((filename) => path.relative(root, filename)),
  [],
  'Remove source modules that are no longer imported',
);
console.log(
  `PASS production assets, avatar integrity, private-file exclusion, lazy 3D/physics and source reachability (${(initialGzip / 1024).toFixed(1)} KiB initial JS gzip).`,
);
