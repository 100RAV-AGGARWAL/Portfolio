import * as THREE from 'three';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Opaque sculpted hair shares the normal pass with the other skinned meshes.
class AvatarAO extends SSAOPass {
  render(renderer) {
    const previousOverride = this.scene.overrideMaterial;
    try {
      this._overrideVisibility();
      this._renderOverride(renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1);
      const uniforms = this.ssaoMaterial.uniforms;
      uniforms.kernelRadius.value = this.kernelRadius;
      uniforms.minDistance.value = this.minDistance;
      uniforms.maxDistance.value = this.maxDistance;
      uniforms.cameraNear.value = this.camera.near;
      uniforms.cameraFar.value = this.camera.far;
      uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
      uniforms.cameraInverseProjectionMatrix.value.copy(this.camera.projectionMatrixInverse);
      this._renderPass(renderer, this.ssaoMaterial, this.ssaoRenderTarget);
      this._renderPass(renderer, this.blurMaterial, this.blurRenderTarget);
      // Do not run SSAOPass's full-size multiply/copy pass. The final shader
      // consumes this blurred AO texture together with the beauty color.
    } finally {
      this._restoreVisibility();
      this.scene.overrideMaterial = previousOverride;
    }
  }
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tBeauty;
  uniform sampler2D tAO;
  uniform vec2 bloomStep;
  uniform float aoStrength;
  uniform float bloomStrength;
  uniform float bloomThreshold;
  varying vec2 vUv;

  vec3 bright(vec4 color) {
    vec3 straight = color.rgb / max(color.a, 0.00001);
    float luminance = dot(straight, vec3(0.2126, 0.7152, 0.0722));
    return color.rgb * smoothstep(bloomThreshold, bloomThreshold + 0.25, luminance);
  }

  void main() {
    vec4 beauty = texture2D(tBeauty, vUv);
    // Keep transparent CSS-background pixels exactly transparent and avoid
    // spending the bloom taps on the empty part of the avatar canvas.
    if (beauty.a <= 0.00001) {
      gl_FragColor = vec4(0.0);
      return;
    }

    vec3 glow = vec3(0.0);
    #ifdef ENABLE_AVATAR_BLOOM
      vec2 x = vec2(bloomStep.x, 0.0);
      vec2 y = vec2(0.0, bloomStep.y);
      glow = bright(beauty) * 4.0;
      glow += (bright(texture2D(tBeauty, vUv - x)) + bright(texture2D(tBeauty, vUv + x))
        + bright(texture2D(tBeauty, vUv - y)) + bright(texture2D(tBeauty, vUv + y))) * 2.0;
      glow += bright(texture2D(tBeauty, vUv - x - y)) + bright(texture2D(tBeauty, vUv + x - y))
        + bright(texture2D(tBeauty, vUv - x + y)) + bright(texture2D(tBeauty, vUv + x + y));
      glow *= 1.0 / 16.0;
    #endif

    float ao = 1.0;
    #ifdef ENABLE_AVATAR_AO
      ao = mix(1.0, clamp(texture2D(tAO, vUv).r, 0.0, 1.0), aoStrength);
    #endif
    // A transparent render target stores coverage-premultiplied color. Work
    // with straight color for nonlinear tone mapping, then restore coverage.
    vec3 color = beauty.rgb / beauty.a * ao + glow * bloomStrength;
    gl_FragColor = vec4(color, beauty.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef PREMULTIPLY_CANVAS_OUTPUT
      gl_FragColor.rgb *= beauty.a;
    #endif
  }
`;

/**
 * Alpha-preserving avatar-only AO and restrained HDR bloom. setSize receives
 * logical CSS pixels after renderer.setSize/setPixelRatio; render draws to the
 * canvas. Tone mapping and output conversion happen once in the final shader.
 */
export function createAvatarPost(renderer, scene, camera, { effects = 'all' } = {}) {
  if (!['all', 'ao', 'bloom', 'none'].includes(effects))
    throw new Error(`Unsupported avatar effects mode: ${effects}`);
  const enableAO = effects === 'all' || effects === 'ao';
  const enableBloom = effects === 'all' || effects === 'bloom';
  const kernelSize = 8;
  const samples = Math.min(2, renderer.capabilities.maxSamples || 0);
  const beauty = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    samples,
  });
  beauty.texture.name = 'AvatarBeautyLinear';
  beauty.texture.generateMipmaps = false;
  const ao = enableAO ? new AvatarAO(scene, camera, 1, 1, kernelSize) : null;
  if (ao) {
    const perspective = camera.isPerspectiveCamera ? 1 : 0;
    ao.ssaoMaterial.defines.PERSPECTIVE_CAMERA = perspective;
    ao.depthRenderMaterial.defines.PERSPECTIVE_CAMERA = perspective;
    ao.kernelRadius = 0.025;

    // A fixed sample pattern keeps captures repeatable between sessions.
    ao.kernel.forEach((sample, index) => {
      const z = (index + 0.5) / kernelSize;
      const radius = Math.sqrt(1 - z * z);
      const angle = index * 2.399963229728653;
      sample
        .set(Math.cos(angle) * radius, Math.sin(angle) * radius, z)
        .multiplyScalar(THREE.MathUtils.lerp(0.1, 1, (index / kernelSize) ** 2));
    });
    ao.noiseTexture.image.data.forEach((_, index, data) => {
      const value = ((index * 37 + 11) % 31) / 15 - 1;
      data[index] = value === 0 ? 0.125 : value; // Avoid normalizing a zero tangent.
    });
    ao.noiseTexture.needsUpdate = true;
  }

  const premultipliedCanvas =
    renderer.getContext().getContextAttributes()?.premultipliedAlpha !== false;
  const composite = new THREE.ShaderMaterial({
    name: 'AvatarAOAndBloomComposite',
    defines: {
      ...(premultipliedCanvas ? { PREMULTIPLY_CANVAS_OUTPUT: '' } : {}),
      ...(enableAO ? { ENABLE_AVATAR_AO: '' } : {}),
      ...(enableBloom ? { ENABLE_AVATAR_BLOOM: '' } : {}),
    },
    uniforms: {
      tBeauty: { value: beauty.texture },
      tAO: { value: ao?.blurRenderTarget.texture || null },
      bloomStep: { value: new THREE.Vector2() },
      aoStrength: { value: 0.18 },
      bloomStrength: { value: 0.025 },
      bloomThreshold: { value: 1.15 },
    },
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: true,
  });
  const quad = new FullScreenQuad(composite);
  const savedClearColor = new THREE.Color();
  let disposed = false;
  const metadata = {
    enabled: true,
    optimized: true,
    mode: effects,
    ssao: enableAO,
    bloom: enableBloom,
    beautySize: [1, 1],
    aoSize: [1, 1],
    msaaSamples: samples,
    aoSamples: enableAO ? kernelSize : 0,
    aoRadius: enableAO ? ao.kernelRadius : 0,
    aoStrength: enableAO ? 0.18 : 0,
    bloomStrength: enableBloom ? 0.025 : 0,
    bloomThreshold: 1.15,
    bloomTaps: enableBloom ? 9 : 0,
    bloomRadiusCssPixels: 2.25,
    alphaMode: 'preserve-beauty-coverage',
    normalPass: enableAO ? 'skinned-geometry' : null,
    drawCalls: 0,
  };

  function setSize(width, height) {
    const logicalWidth = Math.max(1, width),
      logicalHeight = Math.max(1, height);
    const ratio = renderer.getPixelRatio();
    const pixelWidth = Math.max(1, Math.floor(logicalWidth * ratio));
    const pixelHeight = Math.max(1, Math.floor(logicalHeight * ratio));
    const aoScale = Math.min(0.5, 512 / pixelWidth);
    const aoWidth = Math.max(1, Math.round(pixelWidth * aoScale));
    const aoHeight = Math.max(1, Math.round(pixelHeight * aoScale));
    beauty.setSize(pixelWidth, pixelHeight);
    ao?.setSize(aoWidth, aoHeight);
    composite.uniforms.bloomStep.value.set(2.25 / logicalWidth, 2.25 / logicalHeight);
    metadata.beautySize = [pixelWidth, pixelHeight];
    metadata.aoSize = enableAO ? [aoWidth, aoHeight] : [0, 0];
  }

  function render() {
    if (disposed) return;
    const previousTarget = renderer.getRenderTarget();
    const previousAutoClear = renderer.autoClear;
    const previousClearAlpha = renderer.getClearAlpha();
    const previousInfoAutoReset = renderer.info.autoReset;
    const previousScissorTest = renderer.getScissorTest();
    const previousShadowAutoUpdate = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(savedClearColor);
    try {
      renderer.autoClear = false;
      renderer.info.autoReset = false;
      renderer.info.reset();
      renderer.setScissorTest(false);
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(beauty);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      if (ao) {
        const depthRange = Math.max(0.001, camera.far - camera.near);
        ao.minDistance = 0.001 / depthRange;
        ao.maxDistance = 0.06 / depthRange;
        // The beauty render already updated shadows. Normal rendering is unlit
        // and must not pay for a second shadow-map render in the same frame.
        renderer.shadowMap.autoUpdate = false;
        ao.render(renderer);
        renderer.shadowMap.autoUpdate = previousShadowAutoUpdate;
      }

      renderer.setRenderTarget(null);
      renderer.clear(true, true, false);
      quad.render(renderer);
      metadata.drawCalls = renderer.info.render.calls;
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.setClearColor(savedClearColor, previousClearAlpha);
      renderer.setScissorTest(previousScissorTest);
      renderer.autoClear = previousAutoClear;
      renderer.info.autoReset = previousInfoAutoReset;
      renderer.shadowMap.autoUpdate = previousShadowAutoUpdate;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    beauty.dispose();
    ao?.noiseTexture.dispose();
    ao?.dispose();
    composite.dispose();
    quad.dispose();
  }

  const initialSize = renderer.getSize(new THREE.Vector2());
  setSize(initialSize.x, initialSize.y);
  return { setSize, render, dispose, metadata };
}
