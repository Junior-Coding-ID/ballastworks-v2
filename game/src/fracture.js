// BALLASTWORKS v2 — stress & fracture (FINAL LOCK v2, audited formula).
// s_raw = min(1.25, (errPx*28 + 9*dV_impact) / F_max), smoothed with alpha 0.30.
// IMPACT_N_PER_DV is 9 (not the v2 draft's 18): headless telemetry showed
// both round-3 snaps were impact-dominated (errPx 2-4 px, dV 9-16) — the
// impact term, not structural overload, was breaking parts.
// After tick >= 12, s >= 1.0 for 2 substeps in a row snaps the constraint; a beam
// splits in half into two live bodies. Latch releases and keg blasts never count.
import { STRESS } from './config.js';

const { Bodies, Body, Composite, Constraint } = window.Matter;

function anchorWorld(c, which) {
  const b = which === 'A' ? c.bodyA : c.bodyB;
  const p = which === 'A' ? c.pointA : c.pointB;
  if (!b) return null;
  // Matter.js pointAWorld = position + pointA, with no rotation.
  return { x: b.position.x + p.x, y: b.position.y + p.y };
}

/** One stress pass over every tracked constraint. Returns newly snapped records. */
export function evaluateStressAndFracture(state, vfx, sfx) {
  const snapped = [];
  if (state.tick < STRESS.GRACE_TICKS) return snapped;
  for (const rec of state.constraints) {
    const c = rec.c;
    if (!c.bodyA || !c.bodyB || rec.broken) continue;
    const a = anchorWorld(c, 'A'), b = anchorWorld(c, 'B');
    if (!a || !b) continue;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    // Tension-only cables: a slack cable (dist <= rest) has zero stress —
    // its |rest - dist| is slack, not load. Pins and springs use |dist - rest|.
    const errPx = rec.kind === 'cable' ? Math.max(0, dist - (rec.rest ?? 0)) : Math.abs(dist - (rec.rest ?? 0));
    const dV = Math.hypot(c.bodyA.velocity.x - c.bodyB.velocity.x, c.bodyA.velocity.y - c.bodyB.velocity.y);
    const sRaw = Math.min(1.25, (errPx * STRESS.N_PER_PX + STRESS.IMPACT_N_PER_DV * dV) / rec.fMax);
    rec.stress = (1 - STRESS.SMOOTH_ALPHA) * rec.stress + STRESS.SMOOTH_ALPHA * sRaw;
    rec.lastErrPx = errPx; rec.lastDv = dV;
    if (rec.stress >= 1.0) {
      rec.hold += 1;
      if (rec.hold >= STRESS.SNAP_HOLD_SUBSTEPS) {
        rec.broken = true;
        state.events.push({
          type: 'snapDetail', kind: rec.kind, partId: rec.partId,
          a: c.bodyA?.label ?? '?', b: c.bodyB?.label ?? '?',
          errPx: +errPx.toFixed(1), dV: +dV.toFixed(2), stress: +rec.stress.toFixed(2),
          ax: Math.round(c.bodyA?.position.x ?? 0), ay: Math.round(c.bodyA?.position.y ?? 0),
        });
        (state.snapLog ??= []).push(state.events[state.events.length - 1]);
        snapped.push(fractureBeamInHalf(state, rec, vfx, sfx));
      }
    } else {
      rec.hold = 0;
    }
  }
  state.constraints = state.constraints.filter((r) => !r.broken || r.kind === 'pin');
  return snapped.filter(Boolean);
}

/** Snap one constraint; a beam body splits at its midpoint into two live halves. */
export function fractureBeamInHalf(state, rec, vfx, sfx) {
  const c = rec.c;
  const mid = { x: (c.bodyA.position.x + c.bodyB.position.x) / 2, y: (c.bodyA.position.y + c.bodyB.position.y) / 2 };
  Composite.remove(state.world, c);
  if (vfx) vfx.burst('snap', mid.x, mid.y);
  if (sfx) sfx('fracture');
  state.events.push({ type: 'snap', x: mid.x, y: mid.y });
  // If the constraint was a beam's own span (cable/spring), nothing else splits.
  if (rec.kind === 'cable' || rec.kind === 'spring') return { x: mid.x, y: mid.y, kind: rec.kind };
  // Split the longer beam body attached to this pin into two halves.
  const beamBody = [c.bodyA, c.bodyB].find((b) => b?.plugin?.part === 'timber' || b?.plugin?.part === 'girder');
  if (!beamBody) return { x: mid.x, y: mid.y, kind: 'pin' };
  const recBody = state.records.find((r) => r.body === beamBody);
  if (!recBody || recBody.broken) return { x: mid.x, y: mid.y, kind: 'pin' };
  recBody.broken = true;
  const len = beamBody.plugin.bw ?? 96, th = beamBody.plugin.bh ?? 12;
  const half = len / 2, ang = beamBody.angle;
  const dx = (Math.cos(ang) * half) / 2, dy = (Math.sin(ang) * half) / 2;
  const mkHalf = (sx) => {
    const h = Bodies.rectangle(beamBody.position.x + sx * dx, beamBody.position.y + sx * dy, half, th, {
      angle: ang, density: beamBody.density, friction: beamBody.friction, label: beamBody.label,
    });
    h.plugin = { ...beamBody.plugin, bw: half, split: true };
    h.collisionFilter.group = -1;
    h.frictionAir = beamBody.frictionAir;
    Body.setVelocity(h, beamBody.velocity);
    Body.setAngularVelocity(h, beamBody.angularVelocity + sx * 0.05);
    Composite.add(state.world, h);
    state.records.push({ body: h, part: recBody.part, constraints: [], stress: 1, hold: 0, broken: true });
    return h;
  };
  mkHalf(-1); mkHalf(1);
  // Drop every other constraint that referenced the split body, so no pin
  // dangles on a removed body.
  for (const r of [...state.constraints]) {
    if ((r.c.bodyA === beamBody || r.c.bodyB === beamBody) && r.c !== c) {
      Composite.remove(state.world, r.c);
      r.broken = true;
    }
  }
  state.constraints = state.constraints.filter((r) => !r.broken || r.kind === 'pin');
  Composite.remove(state.world, beamBody);
  if (vfx) vfx.burst('splinters', mid.x, mid.y);
  return { x: mid.x, y: mid.y, kind: beamBody.plugin.part };
}

/** 100 * intact structural parts / initial structural parts (latch/keg excluded). */
export function computeIntegrityPct(state) {
  const structural = state.records.filter((r) => r.body && (r.part.id === 'timber' || r.part.id === 'girder'));
  if (!structural.length) return 100;
  const intact = structural.filter((r) => !r.broken).length;
  return Math.round((intact / structural.length) * 100);
}

/** Highest live stress across all constraints (for the HUD stress meter). */
export function maxStressPct(state) {
  let m = 0;
  for (const r of state.constraints) m = Math.max(m, r.stress);
  return Math.round(m * 100);
}
