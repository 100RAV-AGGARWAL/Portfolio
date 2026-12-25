import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function configureRenderer(renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

/** A local studio rig. The real HDR download starts only when requested. */
export function createStudio(renderer, scene, { onChange = () => {} } = {}) {
  const rig = new THREE.Group();
  scene.add(rig);
  const ambient = new THREE.HemisphereLight('#f4e9da', '#33414b', 0.22);
  const key = new THREE.DirectionalLight('#fff0df', 2.85);
  const fill = new THREE.DirectionalLight('#dce8f6', 0.62);
  const rim = new THREE.DirectionalLight('#fff2dc', 1.6);
  key.position.set(-3.2, 4.2, 2.6);
  fill.position.set(2.7, 1.7, 3.5);
  rim.position.set(2, 2.9, -2.5);
  for (const light of [key, fill, rim]) {
    light.target.position.set(0, 1.2, 0);
    rig.add(light, light.target);
  }
  rig.add(ambient);
  key.castShadow = true;
  const shadowSize = 1024;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(key.shadow.camera, {
    left: -0.95,
    right: 0.95,
    top: 1.15,
    bottom: -1.15,
    near: 0.1,
    far: 9,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.004;
  let environment,
    pending,
    disposed = false;
  const metadata = {
    environment: 'not-requested',
    environmentIntensity: 0.34,
    shadowSize,
    keyIntensity: key.intensity,
    fillIntensity: fill.intensity,
    rimIntensity: rim.intensity,
    ambientIntensity: ambient.intensity,
  };
  function fallbackEnvironment() {
    const room = new RoomEnvironment(),
      pmrem = new THREE.PMREMGenerator(renderer);
    environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    pmrem.dispose();
  }
  scene.environmentIntensity = metadata.environmentIntensity;
  scene.environmentRotation.y = 0.35;
  return {
    metadata,
    follow(x) {
      rig.position.x = x;
    },
    loadEnvironment(signal) {
      if (pending) return pending;
      metadata.environment = 'loading';
      onChange();
      pending = (async () => {
        let hdr, pmrem;
        try {
          const [{ HDRLoader }, response] = await Promise.all([
            import('three/addons/loaders/HDRLoader.js'),
            fetch('/assets/environment/studio-small-09-1k.hdr', { signal }),
          ]);
          if (!response.ok) throw new Error('Studio environment could not be loaded');
          const bytes = await response.arrayBuffer();
          if (disposed || signal?.aborted) return;
          const parsed = new HDRLoader().parse(bytes);
          hdr = new THREE.DataTexture(
            parsed.data,
            parsed.width,
            parsed.height,
            THREE.RGBAFormat,
            parsed.type,
          );
          hdr.colorSpace = THREE.LinearSRGBColorSpace;
          hdr.needsUpdate = true;
          hdr.mapping = THREE.EquirectangularReflectionMapping;
          hdr.minFilter = THREE.LinearFilter;
          hdr.magFilter = THREE.LinearFilter;
          hdr.flipY = true;
          pmrem = new THREE.PMREMGenerator(renderer);
          environment = pmrem.fromEquirectangular(hdr);
          scene.environment = environment.texture;
          metadata.environment = 'studio-small-09-1k-hdr';
        } catch (error) {
          if (disposed || signal?.aborted) return;
          fallbackEnvironment();
          metadata.environment = 'generated-room-fallback';
        } finally {
          hdr?.dispose();
          pmrem?.dispose();
        }
        if (!disposed) onChange();
      })();
      return pending;
    },
    dispose() {
      disposed = true;
      environment?.dispose();
      key.shadow.map?.dispose();
      key.shadow.mapPass?.dispose();
      scene.remove(rig);
    },
  };
}
