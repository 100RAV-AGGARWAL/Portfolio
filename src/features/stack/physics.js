const STEP = 1 / 60;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Fixed-step 3D spheres: central attraction, impulse collisions and a kinematic pointer. */
export function createStackPhysics(items, width, height) {
  const radius = Math.max(12, Math.min(68, Math.sqrt((width * height) / (items.length * 3.6))));
  const center = { x: width / 2, y: height / 2 };
  let collisions = 0,
    bursts = 0,
    time = 0,
    releaseUntil = 0;
  let pointer = null;
  const bodies = items.map((item, index) => {
    const angle = index * 2.399963;
    const distance = Math.sqrt(index) * radius * 1.4;
    const r = radius * [1.08, 0.91, 1.16, 0.95, 1][index % 5];
    return {
      id: item.id,
      radius: r,
      x: clamp(center.x + Math.cos(angle) * distance, r, width - r),
      y: clamp(center.y + Math.sin(angle) * distance * 0.8, r, height - r),
      z: Math.sin(index * 1.8) * radius * 1.3,
      vx: 0,
      vy: 0,
      vz: 0,
      angle: 0,
      spin: 0,
    };
  });
  function step() {
    time += STEP;
    const released = time < releaseUntil;
    for (const body of bodies) {
      const attraction = released ? 0.3 : 2.7;
      body.vx += (center.x - body.x) * attraction * STEP;
      body.vy += (center.y - body.y) * attraction * 1.25 * STEP;
      body.vz += -body.z * attraction * 1.8 * STEP;
      if (pointer) {
        const dx = body.x - pointer.x,
          dy = body.y - pointer.y,
          dz = body.z - radius * 1.4;
        const distance = Math.hypot(dx, dy, dz) || 1;
        const reach = body.radius + radius * 1.5;
        if (distance < reach) {
          const force = (reach - distance) * 24 * STEP;
          body.vx += (dx / distance) * force;
          body.vy += (dy / distance) * force;
          body.vz += (dz / distance) * force;
          body.spin += clamp(dx * 0.00002, -0.015, 0.015);
        }
      }
      const damping = released ? 0.992 : 0.964;
      for (const axis of ['x', 'y', 'z']) {
        body[`v${axis}`] = clamp(body[`v${axis}`] * damping, -radius * 18, radius * 18);
        body[axis] += body[`v${axis}`] * STEP;
      }
      body.spin = (body.spin - body.angle * 0.018) * 0.94;
      body.angle += body.spin;
    }
    // Position correction plus normal impulse; equal density gives larger balls more inertia.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i],
            b = bodies[j];
          const dx = b.x - a.x,
            dy = b.y - a.y,
            dz = b.z - a.z;
          const distance = Math.hypot(dx, dy, dz) || 0.001;
          const overlap = a.radius + b.radius - distance;
          if (overlap <= 0) continue;
          if (pass === 0) collisions++;
          const nx = dx / distance,
            ny = dy / distance,
            nz = dz / distance;
          const weight = b.radius ** 3 / (a.radius ** 3 + b.radius ** 3);
          const correction = Math.max(0, overlap - 0.05) * 0.85;
          a.x -= nx * correction * weight;
          b.x += nx * correction * (1 - weight);
          a.y -= ny * correction * weight;
          b.y += ny * correction * (1 - weight);
          a.z -= nz * correction * weight;
          b.z += nz * correction * (1 - weight);
          const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
          if (relative < 0) {
            const impulse = -relative * 1.65;
            a.vx -= nx * impulse * weight;
            b.vx += nx * impulse * (1 - weight);
            a.vy -= ny * impulse * weight;
            b.vy += ny * impulse * (1 - weight);
            a.vz -= nz * impulse * weight;
            b.vz += nz * impulse * (1 - weight);
          }
        }
      }
      for (const body of bodies) {
        for (const [axis, min, max] of [
          ['x', body.radius + 4, width - body.radius - 4],
          ['y', body.radius + 4, height - body.radius - 4],
          ['z', -radius * 2.4, radius * 2.4],
        ]) {
          const position = clamp(body[axis], min, max);
          if (position !== body[axis]) body[`v${axis}`] *= -0.65;
          body[axis] = position;
        }
      }
    }
  }
  // A settled, readable composition is also the reduced-motion and WebGL fallback view.
  for (let i = 0; i < 200; i++) step();
  return {
    bodies,
    width,
    height,
    radius,
    step,
    setPointer(point) {
      pointer = point;
    },
    scrollImpulse(delta) {
      const impulse = clamp(delta, -60, 60) * 0.65;
      bodies.forEach((body, index) => {
        body.vy += impulse;
        body.vx += Math.sin(index * 2.4) * impulse * 0.4;
        body.spin += impulse * 0.00015;
      });
    },
    burst(x = center.x, y = center.y) {
      bursts++;
      releaseUntil = time + 0.65;
      bodies.forEach((body, index) => {
        const dx = body.x - x || Math.cos(index * 2.4),
          dy = body.y - y || Math.sin(index * 2.4);
        const length = Math.hypot(dx, dy) || 1;
        body.vx += (dx / length) * radius * 8;
        body.vy += (dy / length) * radius * 8;
        body.vz += Math.sin(index * 2.4) * radius * 2;
        body.spin = (index % 2 ? 1 : -1) * 0.035;
      });
    },
    snapshot() {
      return {
        collisions,
        bursts,
        width,
        height,
        spread:
          bodies.reduce((sum, body) => sum + Math.hypot(body.x - center.x, body.y - center.y), 0) /
          bodies.length,
        bodies: bodies.map(({ id, x, y, z, radius, angle }) => ({ id, x, y, z, radius, angle })),
      };
    },
    dispose() {
      pointer = null;
      bodies.length = 0;
    },
  };
}
