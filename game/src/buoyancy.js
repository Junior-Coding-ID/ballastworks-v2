// BALLASTWORKS v2 — tidal buoyancy: one water density, pure Archimedes.
// F_b = -rho * A * f_sub * g_y * g_scale; only cedar (0.0014) floats at 58%
// submersion; every metal and the 2.5T ballast sink in proportion.
import { WATER } from './config.js';

const { Body } = window.Matter;

/** Wave surface height at x and sim time t (seconds). */
export function getWaveY(x, simTime, baseWaterY) {
  return baseWaterY + 4 * Math.sin(0.018 * x + 2.2 * simTime);
}

/** Lift + exponential water damping for every submerged body; foam when it
 * cuts the surface. Damping is a per-substep velocity scale — the old
 * quadratic force (-0.008*f_sub*v|v|) exceeded the body's weight and REVERSED
 * its velocity in a single substep. Variant used (Gemini-2 answer 1):
 * damp = max(0.84, 1 - 0.055*f_sub). */
export function applyTidalBuoyancyAndDrag(state, baseWaterY, simTime, vfx) {
  const { Composite } = window.Matter;
  for (const b of Composite.allBodies(state.world)) {
    if (b.isStatic || !b.plugin?.part) continue;
    const waveY = getWaveY(b.position.x, simTime, baseWaterY);
    const halfH = (b.plugin.bh ?? 16) / 2;
    const bottom = b.position.y + halfH, top = b.position.y - halfH;
    if (bottom <= waveY) continue;
    const fSub = Math.min(1, Math.max(0, (bottom - waveY) / (halfH * 2)));
    const area = (b.plugin.bw ?? 40) * (b.plugin.bh ?? 16);
    const lift = WATER.DENSITY * area * fSub * 1.0 * 0.0008;
    Body.applyForce(b, b.position, { x: 0, y: -lift });
    const damp = Math.max(0.84, 1 - 0.055 * fSub);
    Body.setVelocity(b, { x: b.velocity.x * damp, y: b.velocity.y * damp });
    const vy = b.velocity.y;
    if (vy > WATER.SPLASH_VY && top < waveY && state.tick % 6 === 0 && vfx) {
      vfx.burst('splash', b.position.x, waveY);
    }
  }
}
