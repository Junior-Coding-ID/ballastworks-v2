// BALLASTWORKS v2 — the Matter.js world: engine setup, blueprint compilation
// (rivet graph: parts sharing a node are pinned with stiff constraints), fixed
// substeps, velocity clamping, and the Live Grab Hand for SIMULATE mode.
import { PHYSICS } from './config.js';
import { getPartSpec, isLinearPart } from './materials.js';
import { endpointsOf } from './blueprint.js';

const { Bodies, Body, Composite, Constraint, Engine, Events, Mouse, MouseConstraint } = window.Matter;

export function createPhysicsWorld(contract) {
  const engine = Engine.create({ enableSleeping: false });
  engine.gravity.y = PHYSICS.GRAVITY_Y;
  engine.gravity.scale = PHYSICS.GRAVITY_SCALE;
  engine.constraintIterations = PHYSICS.CONSTRAINT_ITERATIONS;
  engine.positionIterations = PHYSICS.POSITION_ITERATIONS;
  const world = engine.world;
  const state = {
    engine, world, tick: 0, simTime: 0, contract,
    records: [], // {body, part, constraints[], stress, hold, broken}
    constraints: [], // {c, fMax, partId, rest, stress, hold, kind}
    latchGroups: [], kegs: [], wheels: [], thrusters: [],
    waterY: contract.waterY ?? 600, events: [],
  };
  Events.on(engine, 'collisionStart', (ev) => {
    for (const pair of ev.pairs) {
      const a = pair.bodyA, b = pair.bodyB;
      const dv = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
      if (dv > 1.5) state.events.push({ type: 'impact', x: (a.position.x + b.position.x) / 2, y: (a.position.y + b.position.y) / 2, dv });
      for (const body of [a, b]) {
        if (body.plugin?.part === 'keg' && dv > 10.0) state.events.push({ type: 'kegImpact', body, dv });
      }
    }
    state.events = state.events.slice(-12);
  });
  return state;
}

/** Static terrain block (cliff, dock, sea-stack, ground): group 0, never a part.
 * Anchor pegs never collide (mask 0): they are pure pin points, and overlapping
 * one must not shove the structure it anchors apart. */
export function addTerrain(state, kind, x, y, w, h, angle = 0) {
  const opts = { isStatic: true, angle, friction: 0.78, label: kind };
  if (kind === 'anchor') opts.collisionFilter = { group: -1, category: 0, mask: 0 };
  const b = Bodies.rectangle(x, y, w, h, opts);
  b.plugin = { scenery: kind, bw: w, bh: h };
  Composite.add(state.world, b);
  return b;
}

function nodeKey(x, y) { return Math.round(x) + ',' + Math.round(y); }

/** Weld nearly-collinear linear parts that share an endpoint into ONE body.
 * A single rivet pin at a shared node is a HINGE, not a weld: two beams joined
 * at one point fold around it (the v1 trebuchet arm folded at its apex and
 * dumped the cargo before release). Merging collinear neighbours makes the
 * joint rigid; the shared node is kept as a `through` point so other parts
 * (legs, springs, the pivot peg) can still pin to it. Cost accounting is
 * untouched — it sums the original blueprint parts, not the merged bodies. */
export function mergeCollinearParts(parts) {
  const list = parts.map((p) => ({ ...p, through: [...(p.through ?? [])] }));
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      if (!isLinearPart(a.id)) continue;
      const aAng = Math.atan2(a.y2 - a.y1, a.x2 - a.x1);
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        if (b.id !== a.id || !isLinearPart(b.id)) continue;
        const bAng = Math.atan2(b.y2 - b.y1, b.x2 - b.x1);
        let d = Math.abs(aAng - bAng) % Math.PI;
        if (d > Math.PI / 2) d = Math.PI - d;
        if (d > 0.1) continue;
        const aEnds = [{ x: a.x1, y: a.y1 }, { x: a.x2, y: a.y2 }];
        const bEnds = [{ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }];
        for (const ae of aEnds) for (const be of bEnds) {
          if (Math.hypot(ae.x - be.x, ae.y - be.y) < 1) {
            const farA = aEnds.find((e) => e !== ae);
            const farB = bEnds.find((e) => e !== be);
            const merged = { ...a, x1: farA.x, y1: farA.y, x2: farB.x, y2: farB.y, through: [...a.through, { x: ae.x, y: ae.y }, ...b.through] };
            list.splice(j, 1); list.splice(i, 1, merged);
            changed = true; break outer;
          }
        }
      }
    }
  }
  return list;
}

/** Compile a blueprint into live bodies + rivet pins at every shared node. */
export function compileBlueprintToWorld(state, bp) {
  const nodeBodies = new Map(); // node key -> [{body, point}]
  const parts = mergeCollinearParts(bp.parts);
  const mkBody = (part) => {
    const spec = getPartSpec(part.id);
    let body;
    if (part.id === 'wheel') {
      body = Bodies.circle(part.x, part.y, spec.r, { density: spec.density, friction: spec.friction, restitution: 0.1, label: 'wheel' });
    } else if (part.id === 'ballast') {
      body = Bodies.rectangle(part.x, part.y, spec.w, spec.h, { density: spec.density, friction: spec.friction, label: 'ballast', chamfer: { radius: 4 } });
    } else if (part.id === 'thruster') {
      body = Bodies.rectangle(part.x, part.y, spec.w, spec.h, { angle: part.angle ?? 0, density: spec.density, friction: spec.friction, label: 'thruster' });
    } else if (part.id === 'keg') {
      body = Bodies.circle(part.x, part.y, 17, { density: spec.density, friction: spec.friction, restitution: 0.15, label: 'keg' });
    } else if (part.id === 'latch') {
      return null; // latch is a pin, not a body — handled below
    } else {
      const len = Math.hypot(part.x2 - part.x1, part.y2 - part.y1);
      const ang = Math.atan2(part.y2 - part.y1, part.x2 - part.x1);
      body = Bodies.rectangle((part.x1 + part.x2) / 2, (part.y1 + part.y2) / 2, len, spec.thick, {
        angle: ang, density: spec.density, friction: spec.friction, restitution: 0.05, label: part.id, chamfer: { radius: 2 },
      });
    }
    body.plugin = { part: part.id, uid: part.uid, bw: body.plugin?.bw ?? 0 };
    // Matter.js defaults frictionAir to 0.01 at 120 Hz, which eats 88.6% of a
    // projectile's horizontal speed — set the calibrated 0.0015 on every body.
    body.frictionAir = 0.0015;
    if (isLinearPart(part.id)) {
      body.plugin.bw = Math.hypot(part.x2 - part.x1, part.y2 - part.y1);
      body.plugin.bh = spec.thick;
      body.plugin.x1 = part.x1; body.plugin.y1 = part.y1;
      body.plugin.x2 = part.x2; body.plugin.y2 = part.y2;
    } else {
      body.plugin.bw = spec.w ?? spec.r * 2 ?? 42;
      body.plugin.bh = spec.h ?? spec.r * 2 ?? 42;
    }
    if (part.id !== 'cable' && part.id !== 'spring') {
      body.collisionFilter.group = -1; // shared-node parts never self-collide
    }
    Composite.add(state.world, body);
    state.records.push({ body, part, constraints: [], stress: 0, hold: 0, broken: false });
    return body;
  };

  const bodies = new Map(); // uid -> body
  for (const part of parts) {
    if (part.id === 'cable' || part.id === 'spring') continue;
    const b = mkBody(part);
    if (b) bodies.set(part.uid, b);
  }
  // Register node memberships from the blueprint endpoints (+ through-nodes
  // of merged collinear parts, so pivots and braces still attach mid-beam).
  for (const part of parts) {
    const body = bodies.get(part.uid);
    if (!body) continue;
    for (const pt of [...endpointsOf(part), ...(part.through ?? [])]) {
      const k = nodeKey(pt.x, pt.y);
      if (!nodeBodies.has(k)) nodeBodies.set(k, []);
      nodeBodies.get(k).push({ body, x: pt.x, y: pt.y });
    }
  }
  // Rivet pins: every pair of bodies sharing a node gets a stiff pin constraint.
  // Matter.js constraint points are WORLD-AXIS offsets from the body position
  // (pointAWorld = position + pointA, no rotation) — pass them unrotated.
  const localOffset = (body, x, y) => ({ x: x - body.position.x, y: y - body.position.y });
  const pinAt = (a, b, x, y) => {
    const c = Constraint.create({
      bodyA: a.body, pointA: localOffset(a.body, x, y),
      bodyB: b.body, pointB: localOffset(b.body, x, y),
      length: 0, stiffness: PHYSICS.RIVET_STIFFNESS, damping: PHYSICS.RIVET_DAMPING, label: 'pin',
    });
    c.plugin = { rest: 0, fMax: 1200 }; // steel rivet pins: near-unbreakable under static load
    Composite.add(state.world, c);
    state.constraints.push({ c, fMax: 1200, partId: 'pin', rest: 0, stress: 0, hold: 0, kind: 'pin' });
    return c;
  };
  for (const [, members] of nodeBodies) {
    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        pinAt(members[i], members[j], members[i].x, members[i].y);
      }
    }
  }
  // Cables / springs: constraints between the two nearest node bodies.
  const nearestBodyAt = (x, y) => {
    let best = null, bestD = 60;
    for (const [, members] of nodeBodies) for (const m of members) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bestD) { bestD = d; best = m; }
    }
    return best;
  };
  for (const part of bp.parts) {
    if (part.id !== 'cable' && part.id !== 'spring') continue;
    const spec = getPartSpec(part.id);
    const a = nearestBodyAt(part.x1, part.y1), b = nearestBodyAt(part.x2, part.y2);
    if (!a || !b || a.body === b.body) continue;
    const rest = Math.hypot(part.x2 - part.x1, part.y2 - part.y1);
    const c = Constraint.create({
      bodyA: a.body, pointA: localOffset(a.body, part.x1, part.y1),
      bodyB: b.body, pointB: localOffset(b.body, part.x2, part.y2),
      length: rest, stiffness: part.id === 'spring' ? spec.stiffness : 0.9,
      damping: part.id === 'spring' ? spec.damping : 0.1, label: part.id,
    });
    c.plugin = { rest, fMax: spec.fMax, baseStiffness: part.id === 'spring' ? spec.stiffness : 0.9 };
    Composite.add(state.world, c);
    state.constraints.push({ c, fMax: spec.fMax, partId: part.id, rest, stress: 0, hold: 0, kind: part.id });
    state.records.push({ body: null, part, constraints: [c], stress: 0, hold: 0, broken: false });
  }
  // Anchor pegs: any node that sits on a static 'anchor' peg is pinned to the
  // ground itself, so A-frames and cantilevers cannot tip over at their feet.
  for (const [key, members] of nodeBodies) {
    const [nx, ny] = key.split(',').map(Number);
    let peg = null;
    for (const b of Composite.allBodies(state.world)) {
      if (b.isStatic && b.plugin?.scenery === 'anchor' && Math.hypot(b.position.x - nx, b.position.y - ny) < 16) { peg = b; break; }
    }
    if (!peg) continue;
    for (const m of members) {
      const c = Constraint.create({
        bodyA: m.body, pointA: localOffset(m.body, nx, ny),
        bodyB: peg, pointB: localOffset(peg, nx, ny),
        length: 0, stiffness: 1, damping: 0.1, label: 'anchor',
      });
      Composite.add(state.world, c);
    }
  }
  // Latches: pin the nearest node body to the nearest static anchor peg.
  for (const part of bp.parts) {
    if (part.id !== 'latch') continue;
    const dynM = nearestBodyAt(part.x, part.y);
    const dyn = dynM?.body ?? null;
    let peg = null, pegD = 56;
    for (const b of Composite.allBodies(state.world)) {
      if (!b.isStatic || b.plugin?.scenery !== 'anchor') continue;
      const d = Math.hypot(b.position.x - part.x, b.position.y - part.y);
      if (d < pegD) { pegD = d; peg = b; }
    }
    if (dyn && peg) {
      const c = Constraint.create({
        bodyA: dyn, pointA: localOffset(dyn, dynM.x, dynM.y),
        bodyB: peg, pointB: localOffset(peg, part.x, part.y),
        length: 0, stiffness: 1, damping: 0.1, label: 'latch',
      });
      c.plugin = { rest: 0, fMax: 300 };
      Composite.add(state.world, c);
      state.latchGroups.push(c);
    }
  }
  // Axle pins: wheels link to the nearest node within 56 px, at their natural
  // distance — a rigid axle arm.
  for (const rec of state.records) {
    const body = rec.body;
    if (!body || body.isStatic || rec.part.id !== 'wheel') continue;
    let best = null, bestD = 56;
    for (const [, members] of nodeBodies) for (const m of members) {
      if (m.body === body) continue;
      const d = Math.hypot(m.x - body.position.x, m.y - body.position.y);
      if (d < bestD) { bestD = d; best = m; }
    }
    if (!best) continue;
    const c = Constraint.create({
      bodyA: body, pointA: { x: 0, y: 0 },
      bodyB: best.body, pointB: localOffset(best.body, best.x, best.y),
      length: bestD, stiffness: 0.9, damping: 0.1, label: 'axle',
    });
    c.plugin = { rest: bestD, fMax: 600 };
    Composite.add(state.world, c);
    state.constraints.push({ c, fMax: 600, partId: 'wheel', rest: bestD, stress: 0, hold: 0, kind: 'axle' });
  }
  for (const rec of state.records) {
    if (rec.body?.plugin?.part === 'wheel') state.wheels.push(rec.body);
    if (rec.body?.plugin?.part === 'thruster') state.thrusters.push(rec.body);
    if (rec.body?.plugin?.part === 'keg') state.kegs.push(rec.body);
  }
  return state;
}

/** Clamp every dynamic body: no tunneling, no wild spin. */
export function clampBodyVelocities(world) {
  for (const b of Composite.allBodies(world)) {
    if (b.isStatic) continue;
    const sp = Math.hypot(b.velocity.x, b.velocity.y);
    if (sp > PHYSICS.MAX_LINEAR_SPEED) {
      Body.setVelocity(b, { x: (b.velocity.x / sp) * PHYSICS.MAX_LINEAR_SPEED, y: (b.velocity.y / sp) * PHYSICS.MAX_LINEAR_SPEED });
    }
    if (Math.abs(b.angularVelocity) > PHYSICS.MAX_ANGULAR_SPEED) {
      Body.setAngularVelocity(b, Math.sign(b.angularVelocity) * PHYSICS.MAX_ANGULAR_SPEED);
    }
  }
}

/** Advance the world by one fixed tick (2 substeps), running hooks.
 * Cables are tension-only: a slack cable (endpoints closer than its rest
 * length) carries no force and must not push its bodies apart. */
export function stepPhysicsSubsteps(state, hooks = {}) {
  for (let s = 0; s < PHYSICS.SUBSTEPS; s += 1) {
    for (const rec of state.constraints) {
      if (rec.kind !== 'cable' || !rec.c.bodyA || !rec.c.bodyB) continue;
      const ax = rec.c.bodyA.position.x + rec.c.pointA.x, ay = rec.c.bodyA.position.y + rec.c.pointA.y;
      const bx = rec.c.bodyB.position.x + rec.c.pointB.x, by = rec.c.bodyB.position.y + rec.c.pointB.y;
      const dist = Math.hypot(ax - bx, ay - by);
      rec.c.stiffness = dist > (rec.rest ?? 0) ? (rec.c.plugin?.baseStiffness ?? 0.9) : 0;
    }
    if (hooks.beforeSubstep) hooks.beforeSubstep(state, s);
    Engine.update(state.engine, PHYSICS.SUBSTEP_MS);
    clampBodyVelocities(state.world);
    if (hooks.afterSubstep) hooks.afterSubstep(state, s);
  }
  state.tick += 1;
  state.simTime = state.tick / 60;
  if (hooks.afterTick) hooks.afterTick(state);
}

/** Live Grab Hand: drag parts with the mouse while the simulation runs. */
export function attachLiveGrabHand(state, canvas) {
  const mouse = Mouse.create(canvas);
  const grab = MouseConstraint.create(state.engine, { mouse, constraint: { stiffness: 0.2, render: { visible: false } } });
  Composite.add(state.world, grab);
  return grab;
}
