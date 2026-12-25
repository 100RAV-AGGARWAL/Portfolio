import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { loadHumanAvatar } from './human-avatar.js';
import { configureRenderer, createStudio } from './studio.js';
import { createAvatarPost } from './post-processing.js';
import { createRenderMetrics } from './render-metrics.js';

/** Personal human avatar with local, smoothly blended skeletal animations. */
export default function AvatarStage({
  chapter = 0,
  progress = chapter,
  active = true,
  gesture,
  reducedMotion = false,
  paused = false,
  onReady,
  onError,
}) {
  const canvasRef = useRef(null),
    propsRef = useRef(null);
  propsRef.current = {
    chapter,
    progress,
    active,
    gesture,
    reducedMotion,
    paused,
    onReady,
    onError,
  };
  useEffect(() => {
    const canvas = canvasRef.current;
    const abort = new AbortController();
    let renderer, character, studio, post, metrics, frame, observer;
    const diagnostics = new URLSearchParams(window.location.search);
    const diagnosticsEnabled = diagnostics.get('diagnostics') === '1';
    const benchmarkEnabled = diagnosticsEnabled && diagnostics.get('benchmark') === '1';
    const requestedEffects = diagnostics.get('effects');
    const effectMode =
      benchmarkEnabled && ['all', 'ao', 'bloom', 'none', 'direct'].includes(requestedEffects)
        ? requestedEffects
        : 'all';
    let disposed = false,
      failed = false,
      dirty = true;
    let width = 1,
      height = 1,
      lastTime = performance.now();
    let lastChapter = -1,
      lastGestureId;
    let lastPaused,
      lastReduced,
      fpsTime = 0,
      fpsFrames = 0;
    const pointer = { x: 0, y: 0 };
    const debug = {
      loaded: false,
      type: 'personal-human-avatar',
      gestureCount: 0,
      frameCount: 0,
      headRotation: [0, 0, 0],
      neckRotation: [0, 0, 0],
      poseRotation: [],
      poseQuaternions: [],
      fps: 0,
    };
    if (diagnosticsEnabled) window.__portfolioAvatar = debug;
    const fail = (error) => {
      if (disposed || failed) return;
      failed = true;
      debug.error = error.message || String(error);
      canvas.dataset.state = 'error';
      propsRef.current.onError?.(error);
    };
    const scene = new THREE.Scene(),
      camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    camera.position.set(0, 1.3, 6);
    const pivot = new THREE.Group();
    scene.add(pivot);
    // CSS defines the same full-figure box for WebGL and its static fallback.
    let figureHeight, figureTop;
    function layout() {
      const mobile = window.matchMedia(
          '(max-width: 700px), (max-width: 1100px) and (orientation: portrait)',
        ).matches,
        chapter = propsRef.current.chapter;
      const viewHeight = mobile ? 1.35 : 1.28,
        viewWidth = (viewHeight * width) / height;
      const positions = [0.62, 0.245, 0.72, 0.71, 0.71];
      const position = propsRef.current.progress;
      const index = Math.min(3, Math.floor(position));
      const screenX = mobile
        ? 0.5
        : THREE.MathUtils.lerp(positions[index], positions[index + 1], position - index);
      const centerY = 1.31;
      const scale = (figureHeight * viewHeight) / 1.85;
      return {
        x: (screenX - 0.5) * viewWidth,
        y: centerY + (0.5 - figureTop) * viewHeight - 1.84 * scale,
        scale,
        // The slight overhead view in Journey reveals the staggered feet and laces.
        pitch: chapter === 2 ? 0.115 : 0,
        yaw: mobile ? 0 : chapter === 1 ? 0.035 : chapter === 2 ? -0.19 : -0.09,
        viewHeight,
        viewWidth,
        centerY,
      };
    }
    function resize() {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      const styles = getComputedStyle(canvas);
      figureTop = parseFloat(styles.getPropertyValue('--guide-top')) / 100;
      figureHeight = parseFloat(styles.getPropertyValue('--guide-height')) / 100;
      // Bound the full-screen render target while retaining some supersampling
      // on standard displays for facial detail and fine hair.
      const nativeRatio = window.devicePixelRatio || 1;
      const pixelBudgetRatio = Math.sqrt(3500000 / (width * height));
      const renderRatio = Math.min(Math.max(nativeRatio, 1.15), 1.5, pixelBudgetRatio);
      renderer.setPixelRatio(renderRatio);
      renderer.setSize(width, height, false);
      const target = layout();
      camera.left = -target.viewWidth / 2;
      camera.right = target.viewWidth / 2;
      camera.top = target.viewHeight / 2;
      camera.bottom = -target.viewHeight / 2;
      camera.position.y = target.centerY;
      camera.lookAt(0, target.centerY, 0);
      camera.updateProjectionMatrix();
      post?.setSize(width, height);
      if (lastChapter < 0 || propsRef.current.reducedMotion || propsRef.current.paused) {
        pivot.position.set(target.x, target.y, 0);
        pivot.scale.setScalar(target.scale);
        pivot.rotation.set(target.pitch, target.yaw, 0);
      }
      debug.renderSize = [canvas.width, canvas.height];
      dirty = true;
    }
    function pointerMove(event) {
      if (event.pointerType === 'touch') return;
      const bounds = canvas.getBoundingClientRect(),
        target = layout(),
        center = (target.x / target.viewWidth + 0.5) * width;
      pointer.x = THREE.MathUtils.clamp(
        (event.clientX - bounds.left - center) / (width * 0.45),
        -1,
        1,
      );
      pointer.y = THREE.MathUtils.clamp(
        (event.clientY - bounds.top - height * 0.25) / (height * 0.65),
        -1,
        1,
      );
    }
    function resetPointer() {
      pointer.x = pointer.y = 0;
    }
    function contextLost(event) {
      event.preventDefault();
      fail(new Error('3D rendering is unavailable. Showing a still render of the guide.'));
    }
    function draw() {
      studio?.follow(pivot.position.x);
      metrics?.begin();
      renderer.info.reset();
      if (post) post.render();
      else renderer.render(scene, camera);
      metrics?.end();
      debug.frameCount++;
      debug.drawCalls = renderer.info.render.calls;
      dirty = false;
    }
    function render(now) {
      if (disposed || failed) return;
      frame = requestAnimationFrame(render);
      const elapsed = Math.max(0, (now - lastTime) / 1000),
        delta = Math.min(elapsed, 0.1);
      lastTime = now;
      const props = propsRef.current;
      debug.paused = props.paused;
      debug.reducedMotion = props.reducedMotion;
      if (document.hidden || !props.active || props.chapter === 0) return;
      if (studio.metadata.environment === 'not-requested') studio.loadEnvironment(abort.signal);
      metrics?.frame(elapsed * 1000);
      if (props.chapter !== lastChapter) {
        lastChapter = props.chapter;
        debug.chapter = props.chapter;
        resize();
        dirty = true;
      }
      if (lastPaused !== props.paused || lastReduced !== props.reducedMotion) {
        lastPaused = props.paused;
        lastReduced = props.reducedMotion;
        dirty = true;
      }
      if (props.paused) {
        if (dirty) draw();
        return;
      }
      if (props.gesture?.id !== lastGestureId) {
        lastGestureId = props.gesture?.id;
        debug.gesture = props.gesture?.name;
        debug.gestureCount++;
        dirty = true;
      }
      if (props.reducedMotion && !dirty) return;
      const target = layout(),
        blend = props.reducedMotion ? 1 : 1 - Math.exp(-delta * 4.5);
      pivot.position.x = THREE.MathUtils.lerp(pivot.position.x, target.x, blend);
      pivot.position.y = THREE.MathUtils.lerp(pivot.position.y, target.y, blend);
      pivot.scale.setScalar(THREE.MathUtils.lerp(pivot.scale.x, target.scale, blend));
      debug.figureScale = pivot.scale.x;
      pivot.rotation.x = THREE.MathUtils.lerp(pivot.rotation.x, target.pitch, blend);
      pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, target.yaw, blend);
      Object.assign(
        debug,
        character.update({
          delta,
          pointer,
          gesture: props.gesture,
          reducedMotion: props.reducedMotion,
        }),
      );
      debug.position = [pivot.position.x, pivot.position.y];
      draw();
      fpsTime += elapsed;
      fpsFrames++;
      if (fpsTime > 1) {
        debug.fps = Math.round(fpsFrames / fpsTime);
        fpsTime = 0;
        fpsFrames = 0;
      }
    }
    try {
      canvas.dataset.state = 'loading';
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        // The beauty target supplies MSAA. Applying it again to the full-screen
        // composite wastes bandwidth without improving the avatar's edges.
        antialias: effectMode === 'direct',
        powerPreference: 'high-performance',
      });
      renderer.setClearColor(0x000000, 0);
      configureRenderer(renderer);
      renderer.info.autoReset = false;
      studio = createStudio(renderer, scene, {
        onChange: () => {
          dirty = true;
        },
      });
      post =
        effectMode !== 'direct'
          ? createAvatarPost(renderer, scene, camera, { effects: effectMode })
          : null;
      metrics = createRenderMetrics(renderer, benchmarkEnabled);
      debug.studio = studio.metadata;
      debug.effects = post?.metadata || {
        enabled: false,
        mode: 'direct',
        ssao: false,
        bloom: false,
      };
      debug.metrics = metrics.samples;
      debug.resetMetrics = () => metrics.reset();
      debug.rendererSettings = {
        toneMapping: 'ACESFilmic',
        outputColorSpace: renderer.outputColorSpace,
        exposure: renderer.toneMappingExposure,
        antialias: true,
        softShadows: renderer.shadowMap.enabled,
        camera: 'orthographic',
        near: camera.near,
        far: camera.far,
      };
      resize();
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
      window.addEventListener('pointermove', pointerMove, { passive: true });
      window.addEventListener('blur', resetPointer);
      document.documentElement.addEventListener('pointerleave', resetPointer);
      canvas.addEventListener('webglcontextlost', contextLost);
      loadHumanAvatar({
        signal: abort.signal,
        maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
        diagnostics: diagnosticsEnabled,
      })
        .then((avatar) => {
          if (disposed || failed) {
            avatar.dispose();
            return;
          }
          character = avatar;
          pivot.add(character.group);
          Object.assign(
            debug,
            character.metadata,
            character.update({ immediate: true, reducedMotion: propsRef.current.reducedMotion }),
          );
          resize();
          draw();
          debug.capture = () => {
            draw();
            return canvas.toDataURL('image/png');
          };
          debug.loaded = true;
          canvas.dataset.state = 'ready';
          propsRef.current.onReady?.({ source: 'personal-human-avatar' });
          lastTime = performance.now();
          frame = requestAnimationFrame(render);
        })
        .catch((error) => {
          if (error.name !== 'AbortError') fail(error);
        });
    } catch (error) {
      fail(error);
    }
    return () => {
      disposed = true;
      abort.abort();
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('blur', resetPointer);
      document.documentElement.removeEventListener('pointerleave', resetPointer);
      canvas.removeEventListener('webglcontextlost', contextLost);
      metrics?.dispose();
      post?.dispose();
      studio?.dispose();
      character?.dispose();
      renderer?.dispose();
      if (window.__portfolioAvatar === debug) delete window.__portfolioAvatar;
    };
  }, []);
  return (
    <canvas
      ref={canvasRef}
      className="avatar-canvas"
      aria-label="Sourav's interactive 3D portrait"
      role="img"
    />
  );
}
