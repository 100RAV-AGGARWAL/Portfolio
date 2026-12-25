import React, { useEffect, useRef, useState } from 'react';
import { createStackPhysics } from './physics.js';
import { createStackRenderer } from './renderer.js';

export default function TechnologyBalls({
  items,
  reducedMotion,
  paused,
  active,
  selected,
  onSelect,
}) {
  const arenaRef = useRef(null);
  const canvasRef = useRef(null);
  const nodes = useRef(new Map());
  const world = useRef(null);
  const props = useRef(null);
  props.current = { reducedMotion, paused, active, selected };
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const arena = arenaRef.current;
    const canvas = canvasRef.current;
    let frame,
      renderer,
      previous = 0,
      accumulator = 0,
      disposed = false,
      dirty = true;
    let lastSelected,
      lastScroll = window.scrollY;
    try {
      renderer = createStackRenderer(canvas, items);
      arena.dataset.renderer = 'webgl';
    } catch {
      arena.dataset.renderer = 'fallback';
    }
    const paint = () => {
      if (!world.current) return;
      for (const body of world.current.bodies) {
        const element = nodes.current.get(body.id);
        if (!element) continue;
        element.style.setProperty('--diameter', `${body.radius * 2}px`);
        element.style.transform = `translate3d(${body.x - body.radius}px, ${body.y - body.radius}px, 0) rotate(${-body.angle}rad)`;
        element.style.zIndex = Math.round(body.z + 500);
      }
      renderer?.paint(world.current, props.current.selected);
      dirty = false;
    };
    const resize = () => {
      // Layout dimensions exclude the parent scene's scroll transform.
      const width = arena.clientWidth,
        height = arena.clientHeight;
      if (width < 1 || height < 1) return;
      if (world.current?.width === width && world.current?.height === height) return;
      world.current?.dispose();
      world.current = createStackPhysics(items, width, height);
      renderer?.resize(width, height);
      paint();
      setReady(true);
    };
    const tick = (now) => {
      if (disposed) return;
      frame = requestAnimationFrame(tick);
      const elapsed = previous ? Math.min(now - previous, 80) : 0;
      previous = now;
      if (lastSelected !== props.current.selected) {
        dirty = true;
        lastSelected = props.current.selected;
      }
      if (
        document.hidden ||
        props.current.paused ||
        props.current.reducedMotion ||
        !props.current.active ||
        !world.current
      ) {
        accumulator = 0;
        if (dirty && !document.hidden) paint();
        return;
      }
      accumulator += elapsed;
      let steps = 0;
      while (accumulator >= 1000 / 60 && steps < 5) {
        world.current.step();
        accumulator -= 1000 / 60;
        steps++;
      }
      if (steps || dirty) paint();
    };
    const onScroll = () => {
      const delta = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      if (!props.current.reducedMotion && !props.current.paused && props.current.active)
        world.current?.scrollImpulse(delta);
    };
    const onContextLost = (event) => {
      event.preventDefault();
      renderer?.dispose();
      renderer = null;
      arena.dataset.renderer = 'fallback';
      dirty = true;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    window.addEventListener('scroll', onScroll, { passive: true });
    const observer = new ResizeObserver(resize);
    observer.observe(arena);
    resize();
    frame = requestAnimationFrame(tick);
    const debug = { snapshot: () => world.current?.snapshot() };
    if (new URLSearchParams(window.location.search).get('diagnostics') === '1')
      window.__portfolioStack = debug;
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('scroll', onScroll);
      renderer?.dispose();
      world.current?.dispose();
      world.current = null;
      if (window.__portfolioStack === debug) delete window.__portfolioStack;
    };
  }, [items]);

  const point = (event) => {
    const bounds = arenaRef.current.getBoundingClientRect();
    return {
      x: ((event.clientX - bounds.left) * arenaRef.current.clientWidth) / bounds.width,
      y: ((event.clientY - bounds.top) * arenaRef.current.clientHeight) / bounds.height,
    };
  };
  const burst = (x, y) => {
    if (!reducedMotion && !paused) world.current?.burst(x, y);
  };
  return (
    <div
      className="stack-arena"
      ref={arenaRef}
      data-ready={ready}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse' && !reducedMotion && !paused)
          world.current?.setPointer(point(event));
      }}
      onPointerLeave={() => world.current?.setPointer(null)}
      onPointerCancel={() => world.current?.setPointer(null)}
      onClick={(event) => {
        if (event.detail === 0) return;
        const { x, y } = point(event);
        burst(x, y);
      }}
      aria-label="Interactive technology collection"
    >
      <canvas ref={canvasRef} className="stack-canvas" aria-hidden="true" />
      {items.map((item) => (
        <button
          key={item.id}
          ref={(element) => {
            if (element) nodes.current.set(item.id, element);
            else nodes.current.delete(item.id);
          }}
          className={`tech-ball ball-${item.tone} ${selected?.id === item.id ? 'is-selected' : ''}`}
          data-tech={item.id}
          style={{ '--ball-color': item.color }}
          aria-label={`${item.name} — ${item.group}`}
          aria-pressed={selected?.id === item.id}
          tabIndex={ready && active ? 0 : -1}
          onClick={(event) => {
            onSelect(item);
            if (event.detail === 0) {
              const body = world.current?.bodies.find((body) => body.id === item.id);
              burst(body?.x, body?.y);
            }
          }}
        >
          <span className="ball-print">{item.name}</span>
        </button>
      ))}
    </div>
  );
}
