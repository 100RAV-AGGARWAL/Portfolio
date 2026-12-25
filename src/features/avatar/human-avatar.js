import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyAvatarMaterials } from './materials.js';
import { applyAvatarExpression } from './expression.js';
import { avatarAsset } from '../../data/avatar.js';

const reactionClips = {
  wave: 'Wave',
  present: 'Idle_Talking_Loop',
  think: 'Idle_FoldArms_Loop',
  celebrate: 'Yes',
};
const observedBones = [
  'Head',
  'Neck',
  'LeftArm',
  'RightArm',
  'LeftForeArm',
  'RightForeArm',
  'LeftHand',
  'RightHand',
];
const worldUp = new THREE.Vector3(0, 1, 0),
  worldRight = new THREE.Vector3(1, 0, 0);

export function disposeAvatar(model) {
  const geometries = new Set(),
    materials = new Set(),
    textures = new Set(),
    skeletons = new Set();
  model?.traverse((node) => {
    if (node.geometry) geometries.add(node.geometry);
    if (node.skeleton) skeletons.add(node.skeleton);
    for (const material of [].concat(node.material || [])) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  geometries.forEach((item) => item.dispose());
  skeletons.forEach((item) => item.dispose());
  materials.forEach((item) => item.dispose());
  textures.forEach((item) => {
    item.dispose();
    item.source?.data?.close?.();
  });
}

/** Full-body guide with gestures authored for its folded-arm rest pose. */
export async function loadHumanAvatar({ signal, maxAnisotropy = 4, diagnostics = false } = {}) {
  const [modelResponse, motionResponse] = await Promise.all([
    fetch(avatarAsset.url, { signal }),
    fetch('/assets/avatar/human-motion.json', { signal }),
  ]);
  if (!modelResponse.ok || !motionResponse.ok)
    throw new Error('The avatar assets could not be loaded.');
  const [bytes, motionData] = await Promise.all([
    modelResponse.arrayBuffer(),
    motionResponse.json(),
  ]);
  if (signal?.aborted) throw new DOMException('Avatar loading cancelled', 'AbortError');
  const gltf = await new GLTFLoader().parseAsync(bytes, '/assets/avatar/');
  const model = gltf.scene;
  if (signal?.aborted) {
    disposeAvatar(model);
    throw new DOMException('Avatar loading cancelled', 'AbortError');
  }
  const bones = new Map();
  const metadata = {
    type: 'personal-human-avatar',
    source: 'Sculpted from supplied turnaround views on the portfolio rig',
    revision: avatarAsset.revision,
    animationSource: 'Quaternius CC0 torso motion + authored gestures',
    triangles: 0,
    meshes: 0,
    skinnedMeshes: 0,
    eyeTracking: 'head-and-neck',
    facialRig: false,
  };
  model.traverse((node) => {
    if (node.isBone) bones.set(node.name, node);
    if (!node.isMesh) return;
    node.frustumCulled = false;
    node.castShadow = true;
    node.receiveShadow = true;
    metadata.meshes++;
    if (node.isSkinnedMesh) metadata.skinnedMeshes++;
    metadata.triangles +=
      (node.geometry.index?.count || node.geometry.attributes.position.count) / 3;
  });
  metadata.expression = applyAvatarExpression(model);
  metadata.facialRig = Boolean(metadata.expression);
  metadata.guide = gltf.asset.extras?.guide;
  metadata.materials = applyAvatarMaterials(model, maxAnisotropy);
  model.updateMatrixWorld(true);
  const neutralHeadWorld = bones.get('Head').getWorldQuaternion(new THREE.Quaternion());
  const lids = model.getObjectByName('Blink_lids');
  const blinkTarget = lids?.morphTargetDictionary?.blink;
  if (lids) lids.visible = false;
  let nextBlink = 2.8;
  let blinkStart = -1;
  let blinkCount = 0;
  const clips = motionData.clips.map((item) => THREE.AnimationClip.parse(item));
  metadata.bones = [...bones.keys()];
  metadata.animationClips = clips.map((clip) => clip.name);
  const mixer = new THREE.AnimationMixer(model),
    actions = new Map();
  for (const clip of clips) {
    const action = mixer.clipAction(clip);
    if (clip.name === 'Wave') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    action.setEffectiveWeight(clip.name === 'Idle_Loop' ? 1 : 0);
    action.setEffectiveTimeScale(clip.name === 'Idle_Loop' ? 0.78 : 0.85);
    action.play();
    actions.set(clip.name, action);
  }
  if (!actions.has('Idle_Loop')) {
    disposeAvatar(model);
    throw new Error('The avatar has no resting animation.');
  }
  mixer.update(0);
  const previous = new Map([...bones].map(([name, bone]) => [name, bone.quaternion.clone()]));
  const sampled = new Map([...bones].map(([name, bone]) => [name, bone.quaternion.clone()]));
  const parentWorld = new THREE.Quaternion(),
    currentWorld = new THREE.Quaternion(),
    offset = new THREE.Quaternion();
  const pitch = new THREE.Quaternion(),
    yaw = new THREE.Quaternion();
  const faceTarget = new THREE.Quaternion();
  const forward = new THREE.Vector3();
  let lastGestureId,
    lastReduced,
    elapsed = 0,
    reactionTime = 0,
    reactionLength = 0;
  let activeClip = 'Idle_Loop',
    reactionName = null,
    gazeX = 0,
    gazeY = 0;

  function look(bone, horizontal, vertical) {
    if (!bone) return;
    bone.parent.getWorldQuaternion(parentWorld);
    bone.getWorldQuaternion(currentWorld);
    yaw.setFromAxisAngle(worldUp, horizontal);
    pitch.setFromAxisAngle(worldRight, vertical);
    offset.copy(yaw).multiply(pitch).multiply(currentWorld);
    bone.quaternion.copy(parentWorld.invert()).multiply(offset);
    bone.updateMatrixWorld(true);
  }

  return {
    group: model,
    metadata,
    update({
      delta = 0,
      pointer = { x: 0, y: 0 },
      gesture,
      reducedMotion = false,
      immediate = false,
    } = {}) {
      const changed = gesture?.id !== lastGestureId;
      if (changed) {
        lastGestureId = gesture?.id;
        reactionName = gesture?.name || null;
        reactionTime = 0;
        activeClip = reactionClips[reactionName] || 'Idle_Loop';
        const action = actions.get(activeClip);
        if (!action) activeClip = 'Idle_Loop';
        else if (activeClip === 'Wave') {
          // Keep the wrist motion continuous on repeated clicks during a greeting.
          if (action.getEffectiveWeight() < 0.05 || action.time >= action.getClip().duration * 0.95)
            action.reset();
          else reactionTime = action.time / action.timeScale;
        } else if (action.getEffectiveWeight() < 0.05) action.time = 0;
        const duration = action ? action.getClip().duration / action.timeScale : 0;
        reactionLength =
          activeClip === 'Idle_Talking_Loop'
            ? duration * 1.8
            : activeClip === 'Idle_FoldArms_Loop'
              ? duration * 1.4
              : duration;
      }
      const staticRefresh = reducedMotion && (changed || !lastReduced || immediate);
      lastReduced = reducedMotion;
      if (!reducedMotion) {
        elapsed += delta;
        reactionTime += delta;
      }
      // Let both hands return to rest before blending out of the greeting.
      const fadeOut = activeClip === 'Wave' ? 0.2 : 0.65;
      const finishing =
        activeClip !== 'Idle_Loop' && reactionTime > Math.max(0.8, reactionLength - fadeOut);
      const targetClip = finishing ? 'Idle_Loop' : activeClip;
      const fade = immediate || staticRefresh ? 1 : 1 - Math.exp(-delta * 5.4);
      for (const [name, action] of actions) {
        action.enabled = true;
        action.setEffectiveWeight(
          THREE.MathUtils.lerp(action.getEffectiveWeight(), name === targetClip ? 1 : 0, fade),
        );
        if (staticRefresh)
          action.time =
            name === 'Wave'
              ? action.getClip().duration * 0.47
              : name === 'Yes'
                ? 1
                : action.getClip().duration * 0.35;
      }
      // PropertyMixer may skip unchanged tracks. Restore its last sample before
      // applying overlays, otherwise a gaze offset could accumulate each frame.
      for (const [name, bone] of bones) bone.quaternion.copy(sampled.get(name));
      mixer.update(reducedMotion ? 0 : delta);
      for (const [name, bone] of bones) sampled.get(name).copy(bone.quaternion);
      let blink = 0;
      if (!reducedMotion && lids && Number.isInteger(blinkTarget)) {
        if (elapsed >= nextBlink && blinkStart < 0) blinkStart = elapsed;
        if (blinkStart >= 0) {
          const t = elapsed - blinkStart;
          // Close quickly, pause for a beat and open a little more slowly.
          const ease = (value) => {
            const v = THREE.MathUtils.clamp(value, 0, 1);
            return v * v * (3 - 2 * v);
          };
          blink = t < 0.16 ? ease(t / 0.16) : t < 0.25 ? 1 : 1 - ease((t - 0.25) / 0.25);
          if (t >= 0.5) {
            blinkStart = -1;
            nextBlink = elapsed + [4.8, 3.7, 5.4, 4.1][blinkCount++ % 4];
          }
        }
      } else {
        blinkStart = -1;
        nextBlink = elapsed + 2.8;
      }
      if (lids && Number.isInteger(blinkTarget)) {
        lids.morphTargetInfluences[blinkTarget] = blink;
        lids.visible = blink > 0.001;
      }
      const gazeBlend = reducedMotion || immediate ? 1 : 1 - Math.exp(-delta * 5.5);
      gazeX = THREE.MathUtils.lerp(gazeX, reducedMotion ? 0 : pointer.x, gazeBlend);
      gazeY = THREE.MathUtils.lerp(gazeY, reducedMotion ? 0 : pointer.y, gazeBlend);
      const nodEnvelope =
        reactionName === 'nod' && reactionTime < 2.4
          ? Math.sin(Math.PI * Math.min(1, reactionTime / 2.4))
          : 0;
      const nod = reducedMotion ? 0 : Math.sin(reactionTime * 4.2) * 0.045 * nodEnvelope;
      model.updateMatrixWorld(true);
      look(bones.get('Neck'), gazeX * 0.045, gazeY * 0.018);
      // Aim the face at the visitor in world space. The body's idle/gesture
      // animation must not leave the head looking down at the floor.
      const head = bones.get('Head');
      head.parent.getWorldQuaternion(parentWorld);
      yaw.setFromAxisAngle(worldUp, gazeX * 0.12);
      pitch.setFromAxisAngle(worldRight, gazeY * 0.035 + nod * 0.45 - 0.025);
      faceTarget.copy(yaw).multiply(pitch).multiply(neutralHeadWorld);
      head.quaternion.slerp(parentWorld.invert().multiply(faceTarget), 0.94);
      // Smooth the final skeletal pose too, so a new action never snaps a joint.
      const smoothing = immediate || staticRefresh ? 1 : 1 - Math.exp(-delta * 22);
      for (const [name, bone] of bones) {
        previous.get(name).slerp(bone.quaternion, smoothing);
        bone.quaternion.copy(previous.get(name));
      }
      model.updateMatrixWorld(true);
      if (!diagnostics) return;
      const neck = bones.get('Neck');
      head.getWorldQuaternion(currentWorld);
      forward
        .set(0, 0, 1)
        .applyQuaternion(currentWorld.multiply(neutralHeadWorld.clone().invert()));
      return {
        gazeForward: forward.toArray(),
        blink,
        activeClip: targetClip,
        animationTime: elapsed,
        gestureActive: activeClip !== 'Idle_Loop' && !finishing,
        headRotation: head.rotation.toArray().slice(0, 3),
        neckRotation: neck.rotation.toArray().slice(0, 3),
        poseRotation: observedBones.flatMap((name) =>
          bones.get(name).rotation.toArray().slice(0, 3),
        ),
        poseQuaternions: observedBones.flatMap((name) => bones.get(name).quaternion.toArray()),
        blendWeights: Object.fromEntries(
          [...actions].map(([name, action]) => [name, action.getEffectiveWeight()]),
        ),
      };
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      disposeAvatar(model);
    },
  };
}
