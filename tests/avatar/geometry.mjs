import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';

// Inspect the deployed asset's real geometry without decoding its texture images.
function readGuide() {
  const bytes = readFileSync(new URL('../../public/assets/avatar/sourav.glb', import.meta.url));
  const jsonLength = bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
  const binary = bytes.subarray(28 + jsonLength);
  function attribute(index) {
    const accessor = document.accessors[index];
    const view = document.bufferViews[accessor.bufferView];
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
    const [read, size, ArrayType] = {
      5121: ['readUInt8', 1, Uint16Array],
      5123: ['readUInt16LE', 2, Uint16Array],
      5125: ['readUInt32LE', 4, Uint32Array],
      5126: ['readFloatLE', 4, Float32Array],
    }[accessor.componentType];
    const values = new ArrayType(accessor.count * width);
    for (let i = 0; i < accessor.count; i++)
      for (let c = 0; c < width; c++) {
        values[i * width + c] = binary[read](
          (view.byteOffset || 0) +
            (accessor.byteOffset || 0) +
            i * (view.byteStride || width * size) +
            c * size,
        );
      }
    return new THREE.BufferAttribute(values, width);
  }
  const parts = new Map();
  for (const mesh of document.meshes) {
    const primitive = mesh.primitives[0];
    const attrs = Object.fromEntries(
      Object.entries(primitive.attributes).map(([key, id]) => [key, attribute(id)]),
    );
    parts.set(mesh.name, {
      ...attrs,
      indices: attribute(primitive.indices),
      smile: primitive.targets?.length ? attribute(primitive.targets[0].POSITION) : null,
    });
  }
  return { document, parts };
}

const { document, parts } = readGuide();

test('All guide meshes are indexed, non-degenerate and bound to the 52-joint skeleton', () => {
  const count = document.skins[0].joints.length;
  assert.equal(count, 52);
  for (const node of document.nodes.filter((n) => n.mesh !== undefined)) assert.equal(node.skin, 0);
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (const [name, part] of parts) {
    const {
      POSITION: pos,
      NORMAL: normal,
      WEIGHTS_0: weights,
      JOINTS_0: joints,
      indices,
      TEXCOORD_0: uv,
      smile,
    } = part;
    assert.equal(indices.count % 3, 0);
    for (const attr of Object.values(part)) {
      if (!attr) continue;
      assert.ok(attr.array.every(Number.isFinite), name);
      if (attr !== indices) assert.equal(attr.count, pos.count, name);
    }
    if (uv)
      assert.ok(
        uv.array.every((v) => v >= 0 && v <= 1),
        name,
      );
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 0.002, name);
      let sum = 0;
      const influences = new Set();
      for (let k = 0; k < 4; k++) {
        const j = joints.array[i * 4 + k],
          w = weights.array[i * 4 + k];
        assert.ok(Number.isInteger(j) && j >= 0 && j < count, name);
        assert.ok(w >= 0 && w <= 1, name);
        if (w > 0) {
          assert.ok(!influences.has(j), name + ' must not repeat a skin influence');
          influences.add(j);
        }
        sum += w;
      }
      assert.ok(Math.abs(sum - 1) < 0.0001, name);
    }
    const delta = new THREE.Vector3();
    function face(i, expression) {
      for (const [offset, v] of [a, b, c].entries()) {
        const id = indices.getX(i + offset);
        assert.ok(id < pos.count, name);
        v.fromBufferAttribute(pos, id);
        if (expression) v.add(delta.fromBufferAttribute(smile, id));
      }
      return b.sub(a).cross(c.sub(a));
    }
    for (let i = 0; i < indices.count; i += 3) {
      const n = face(i, false);
      assert.ok(n.length() > 1e-12, name);
      if (smile) assert.ok(n.clone().dot(face(i, true)) > 0, 'No inverted smile triangles');
    }
  }
});

test('The closed-mouth smile moves facial vertices by less than 10 mm', () => {
  const { smile } = parts.get('avaturn_body');
  const delta = new THREE.Vector3();
  let affected = 0,
    maximum = 0;
  for (let i = 0; i < smile.count; i++) {
    const displacement = delta.fromBufferAttribute(smile, i).length();
    if (displacement > 1e-6) affected++;
    maximum = Math.max(maximum, displacement);
  }
  assert.ok(affected > 20);
  assert.ok(maximum > 0 && maximum < 0.01);
});

test('The folded wrists, silver watch, trousers and both sneakers are modeled in the bind pose', () => {
  const bounds = (name) => new THREE.Box3().setFromBufferAttribute(parts.get(name).POSITION);
  const arms = bounds('Forearms'),
    watch = bounds('Bracelet'),
    tee = bounds('Tee');
  const pants = bounds('Chinos'),
    shoes = bounds('Trainers').union(bounds('Soles')).union(bounds('Treads'));
  assert.ok(arms.min.x < -0.2 && arms.max.x > 0.2 && arms.min.y > tee.min.y);
  assert.ok(watch.intersectsBox(arms) && watch.min.x > 0);
  const right = document.skins[0].joints.findIndex(
    (i) => document.nodes[i].name === 'RightForeArm',
  );
  for (const name of ['Bracelet', 'Dial', 'Bezel', 'Indices']) {
    const part = parts.get(name);
    for (let i = 0; i < part.POSITION.count; i++) assert.equal(part.JOINTS_0.getX(i), right);
  }
  assert.ok(tee.intersectsBox(pants) && pants.intersectsBox(shoes));
  assert.ok(shoes.min.y < 0.01 && shoes.min.x < -0.18 && shoes.max.x > 0.18);
  assert.ok(bounds('Quiff').max.y - shoes.min.y > 1.8);
});

test('Each wrist joins the forearm with matching skin weights and normals', () => {
  const hand = parts.get('Hands');
  const arm = parts.get('Forearms');
  const key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(6)).join(',');
  const edge = new Map();
  for (let i = 0; i < hand.POSITION.count; i++) edge.set(key(hand.POSITION, i), i);
  const joined = [0, 0];
  for (let i = 0; i < arm.POSITION.count; i++) {
    const match = edge.get(key(arm.POSITION, i));
    if (match === undefined) continue;
    joined[arm.POSITION.getX(i) > 0 ? 1 : 0]++;
    for (const attribute of ['NORMAL', 'JOINTS_0', 'WEIGHTS_0']) {
      for (let component = 0; component < arm[attribute].itemSize; component++)
        assert.ok(
          Math.abs(
            arm[attribute].array[i * arm[attribute].itemSize + component] -
              hand[attribute].array[match * hand[attribute].itemSize + component],
          ) < 1e-6,
          attribute + ' matches across the moving wrist',
        );
    }
  }
  assert.ok(
    joined.every((count) => count >= 16),
    'Both wrists have a complete shared seam',
  );
});

test('Each low-top is planted, turned out and bound to its own foot', () => {
  const feet = new Map();
  for (const name of ['RightFoot', 'LeftFoot']) {
    const index = document.skins[0].joints.findIndex((i) => document.nodes[i].name === name);
    const shoe = new Map();
    for (const mesh of [
      'Trainers',
      'Soles',
      'Treads',
      'Leather panels',
      'Overlays',
      'Laces',
      'Vents',
    ]) {
      const { POSITION, JOINTS_0, WEIGHTS_0 } = parts.get(mesh);
      const box = new THREE.Box3();
      const p = new THREE.Vector3();
      for (let i = 0; i < POSITION.count; i++) {
        if (JOINTS_0.getX(i) !== index) continue;
        assert.equal(WEIGHTS_0.getX(i), 1);
        box.expandByPoint(p.fromBufferAttribute(POSITION, i));
      }
      assert.ok(!box.isEmpty(), name + ' has ' + mesh);
      shoe.set(mesh, box);
    }
    const sole = shoe.get('Soles');
    assert.ok(sole.intersectsBox(shoe.get('Trainers')));
    assert.ok(sole.intersectsBox(shoe.get('Treads')));
    assert.ok(Math.abs(shoe.get('Treads').min.y) < 0.001);
    const toe = shoe.get('Vents').getCenter(new THREE.Vector3());
    const center = sole.getCenter(new THREE.Vector3());
    assert.ok(toe.z > center.z && Math.abs(toe.x) > Math.abs(center.x));
    feet.set(name, sole);
  }
  assert.ok(feet.get('LeftFoot').max.z > feet.get('RightFoot').max.z + 0.06);
});

test('The motion library animates only valid rig joints and starts and ends with folded arms', () => {
  const { clips } = JSON.parse(
    readFileSync(new URL('../../public/assets/avatar/human-motion.json', import.meta.url)),
  );
  const rig = new Map(
    document.skins[0].joints.map((i) => [document.nodes[i].name, document.nodes[i]]),
  );
  assert.equal(clips.length, 5);
  for (const { tracks } of clips) {
    for (const track of tracks) {
      const bone = rig.get(track.name.split('.')[0]);
      assert.ok(bone, track.name);
      assert.equal(track.values.length, track.times.length * 4);
      const rest = new THREE.Quaternion().fromArray(bone.rotation);
      const q = new THREE.Quaternion();
      for (let i = 0; i < track.times.length; i++) {
        q.fromArray(track.values, 4 * i);
        assert.ok(Math.abs(q.length() - 1) < 1e-5);
        if (/^(Left|Right)/.test(track.name) && (i === 0 || i === track.times.length - 1)) {
          assert.ok(q.normalize().angleTo(rest) < 0.001, track.name);
        }
      }
    }
  }
});

test('Hi raises the watch hand and relaxes the other hand beside the hip', () => {
  const { clips } = JSON.parse(
    readFileSync(new URL('../../public/assets/avatar/human-motion.json', import.meta.url)),
  );
  const wave = clips.find((clip) => clip.name === 'Wave');
  const tracks = new Map(wave.tracks.map((t) => [t.name.split('.')[0], t]));
  const joints = document.nodes.map((node) => {
    const bone = new THREE.Bone();
    bone.name = node.name;
    if (node.translation) bone.position.fromArray(node.translation);
    if (node.rotation) bone.quaternion.fromArray(node.rotation);
    return bone;
  });
  document.nodes.forEach((node, i) => {
    for (const j of node.children || []) joints[i].add(joints[j]);
  });
  const position = (name) =>
    joints.find((bone) => bone.name === name).getWorldPosition(new THREE.Vector3());
  const start = position('LeftHand');
  for (const bone of joints) {
    const track = tracks.get(bone.name);
    if (track) bone.quaternion.fromArray(track.values, 4 * Math.floor(0.47 * track.times.length));
  }
  const down = position('LeftHand');
  assert.ok(position('RightHand').y > position('Neck').y);
  assert.ok(down.y < start.y - 0.22 && Math.abs(down.y - position('Hips').y) < 0.11);
  assert.ok(down.x > 0.215 && down.x < 0.32);

  for (const name of ['LeftHand', 'RightHand', 'LeftForeArm', 'RightForeArm']) {
    const { times, values } = tracks.get(name);
    const rotations = times.map((_, i) =>
      new THREE.Quaternion().fromArray(values, 4 * i).normalize(),
    );
    let travel = 0;
    for (let i = 1; i < times.length; i++) {
      const step = rotations[i - 1].angleTo(rotations[i]);
      assert.ok(step / (times[i] - times[i - 1]) < 6, name + ' angular speed');
      assert.ok(
        rotations[i].angleTo(rotations[0]) < 2.95,
        name + ' stays clear of a half-turn during blending',
      );
      travel += step;
    }
    assert.ok(travel > 0.7, name + ' moves through the greeting');
  }
});
