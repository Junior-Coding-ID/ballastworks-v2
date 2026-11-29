// BALLASTWORKS v2 — every number the game uses, in one place.
// World 1280x720, grid 24 px (1 cell = 1.0 m), fixed 60 Hz tick, 2 physics
// substeps per tick, gravity scale 0.0008, water density 0.0024.
// (FINAL LOCK v2 constants, as audited by the Gemini-2 cross-check.)
export const WORLD = {
  WIDTH: 1280, HEIGHT: 720, GRID_SIZE: 24, PIXELS_PER_METER: 24,
  SNAP_RADIUS_PX: 18, HUD_HEIGHT: 40, TOOLBAR_HEIGHT: 64,
};
export const PHYSICS = {
  FIXED_DT: 1000 / 60, SUBSTEPS: 2, SUBSTEP_MS: 1000 / 120,
  CONSTRAINT_ITERATIONS: 10, POSITION_ITERATIONS: 10,
  GRAVITY_Y: 1.0, GRAVITY_SCALE: 0.0008,
  // Native Matter.js 0.20.0 units (per 16.67 ms): 18.0 = 9.0 px/substep,
  // still under the 12 px minimum beam thickness, so no tunneling.
  MAX_LINEAR_SPEED: 18.0, MAX_ANGULAR_SPEED: 0.36,
  // Pins are stiff (1.0) and lightly damped (0.02): the audited 0.88/0.12
  // bled so much energy through the solver that the trebuchet arm crept
  // instead of swinging (theta 2.45 -> 3.88 in 400 ticks, tip ~50 px/s).
  // Headless measurement, not a guess: with 1.0/0.02 the arm swings freely.
  RIVET_STIFFNESS: 1.0, RIVET_DAMPING: 0.02,
};
export const WATER = { DENSITY: 0.0024, SPLASH_VY: 3.6 };
// Water drag is exponential velocity damping, NOT a quadratic force: the
// quadratic force reversed a light body's velocity inside one substep.
// Variant used: damp = max(0.84, 1 - 0.055 * f_sub) per substep.
export const STRESS = {
  N_PER_PX: 28, IMPACT_N_PER_DV: 9, SMOOTH_ALPHA: 0.30,
  GRACE_TICKS: 12, SNAP_HOLD_SUBSTEPS: 2,
  AMBER: 0.65, RED: 0.85,
};
export const SCORING = { BASE: 1000, BUDGET_PER_CR: 2, INTEGRITY_PER_PCT: 5, TIME_PER_SEC: 30 };
export const PALETTE = {
  skyTop: '#f1e2be', skyBottom: '#b8d6e4', sea: '#21687a', seaDeep: '#155263',
  basalt: '#3f4852', basaltDark: '#2c333c', sand: '#c9a86a',
  cedar: '#b07a3e', cedarDark: '#7d5426', iron: '#5d6b7a', ironDark: '#39434f',
  brass: '#c8a13a', copper: '#b0663a', ink: '#1e242b', paper: '#f4ead2',
  amber: '#f59e0b', red: '#ef4444', terracotta: '#a85438', terracottaDark: '#7c3a24',
  green: '#2e7d46', gold: '#d9b23a',
};

/** Seeded RNG (mulberry32): zero Math.random() on the simulation / VFX path. */
export function createSeededRng(seed) {
  let a = (seed >>> 0) || 1;
  return {
    next() {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) { return min + this.next() * (max - min); },
    int(min, max) { return Math.floor(this.range(min, max + 1)); },
  };
}
