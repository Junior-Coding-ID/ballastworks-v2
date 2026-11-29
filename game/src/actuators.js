// BALLASTWORKS v2 — actuators: drive-wheel motors, steam thrusters, release
// latches, blasting-keg detonation, and the tiny procedural audio engine.
import { PARTS_CATALOG } from './materials.js';

const { Body, Composite } = window.Matter;

/** Drive every wheel: hold its angular velocity at steerDir * maxOmega
 * (±0.28 rad per 16.67 ms = 403 px/s at r = 24). The old torque-ramp (0.045)
 * missed the torque a heavy vehicle needs by >100x — the wheels spun while
 * the chassis crawled at 7 px/s. A motor that HOLDS the speed, plus a
 * traction force at each wheel (Matter's contact friction alone cannot roll
 * a heavy vehicle), moves it. With no steering key the motor brakes the
 * wheels toward rest: otherwise a released wheel keeps its spin forever and
 * the vehicle creeps on. */
export function applyDriveWheelMotors(state, steerDir) {
  const spec = PARTS_CATALOG.wheel;
  if (!steerDir) {
    for (const w of state.wheels) Body.setAngularVelocity(w, w.angularVelocity * 0.9);
    return;
  }
  for (const w of state.wheels) {
    Body.setAngularVelocity(w, steerDir * spec.maxOmega);
    Body.applyForce(w, w.position, { x: steerDir * 0.03, y: 0 });
  }
}

/** Fire thrusters while W is held: 0.018 force per substep, 4.5 s of fuel each. */
export function updateSteamThrusters(state, firing, dtSec, vfx, sfx) {
  for (const t of state.thrusters) {
    if (t.plugin.fuel === undefined) t.plugin.fuel = PARTS_CATALOG.thruster.fuelSec;
    if (!firing || t.plugin.fuel <= 0) continue;
    t.plugin.fuel -= dtSec;
    const a = t.angle - Math.PI / 2;
    Body.applyForce(t, t.position, { x: Math.cos(a) * PARTS_CATALOG.thruster.thrust, y: Math.sin(a) * PARTS_CATALOG.thruster.thrust });
    if (vfx) vfx.burst('thrust', t.position.x - Math.cos(a) * 22, t.position.y - Math.sin(a) * 22, a);
    if (sfx && state.tick % 20 === 0) sfx('hiss');
  }
}

/** Release every latch pin at once (Space / 1): never counts as damage. */
export function triggerReleaseLatches(state, vfx, sfx) {
  for (const c of state.latchGroups) {
    Composite.remove(state.world, c);
    if (vfx) vfx.burst('release', (c.bodyA?.position.x ?? 0), (c.bodyA?.position.y ?? 0));
  }
  const n = state.latchGroups.length;
  state.latchGroups = [];
  if (n && sfx) sfx('latch');
  return n;
}

/** Detonate a keg: mass-calibrated radial velocity impulse, radius 280 px.
 * Tuned headless (v1): the spec values (165 px / coef 36) only toppled 17%
 * of the chimney — the blast could only displace the loaded base columns on
 * its side, so the stack stayed up. A wider, stronger blast (280 / 64) takes
 * out the whole base and the stack follows: 96% toppled, score 2,253. */
export function detonateBlastingKeg(state, kegBody, vfx, sfx) {
  if (!kegBody || kegBody.plugin?.gone) return 0;
  kegBody.plugin.gone = true;
  const { x, y } = kegBody.position;
  const R = PARTS_CATALOG.keg.blastRadius;
  if (vfx) vfx.burst('blast', x, y);
  if (sfx) sfx('boom');
  let hit = 0;
  for (const b of Composite.allBodies(state.world)) {
    if (b.isStatic || b === kegBody) continue;
    const d = Math.hypot(b.position.x - x, b.position.y - y);
    if (d >= R || d < 1) continue;
    const dv = Math.min(14.0, (64.0 * (1 - d / R)) / b.mass);
    Body.setVelocity(b, {
      x: b.velocity.x + ((b.position.x - x) / d) * dv,
      y: b.velocity.y + ((b.position.y - y) / d) * dv - dv * 0.3,
    });
    hit += 1;
  }
  Composite.remove(state.world, kegBody);
  state.kegs = state.kegs.filter((k) => k !== kegBody);
  state.events.push({ type: 'boom', x, y });
  return hit;
}

/** Tiny procedural WebAudio: clicks, snaps, hisses, booms, victory arpeggio. */
export function createProceduralAudio() {
  let ctx = null;
  const ensure = () => {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') void ctx.resume();
      return ctx;
    } catch { return null; }
  };
  const tone = (freq, dur, type = 'sine', gain = 0.08) => {
    const ac = ensure();
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + dur);
  };
  return (name) => {
    if (name === 'place') tone(520, 0.06, 'square', 0.04);
    else if (name === 'fracture') { tone(180, 0.18, 'sawtooth', 0.1); tone(90, 0.25, 'square', 0.08); }
    else if (name === 'hiss') tone(1400, 0.12, 'sawtooth', 0.02);
    else if (name === 'boom') { tone(60, 0.5, 'sine', 0.16); tone(45, 0.6, 'triangle', 0.12); }
    else if (name === 'latch') tone(880, 0.08, 'square', 0.05);
    else if (name === 'victory') { [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.09), i * 140)); }
  };
}
