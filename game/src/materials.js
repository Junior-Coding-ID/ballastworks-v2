// BALLASTWORKS v2 — the nine buildable parts (FINAL LOCK v2 table, audited).
// Linear parts (#1-4) cost by length: Cost(L) = max(15, 5*round(base96*(L/96)/5)).
// Module parts (#5-9) cost flat. Densities, masses and F_max are the audited
// v2 values; the wheel motor is a velocity clamp (see actuators.js), because
// a raw torque of 0.045 missed the torque a loaded wheel needs by >100x.
export const PARTS_CATALOG = {
  timber:   { name: 'Cedar Beam',  kind: 'linear', lenMin: 48, lenMax: 192, thick: 12, density: 0.0014, mass96: 1.61, fMax: 145, baseCost96: 35, friction: 0.58, buoyant: true,  color: '#b07a3e' },
  girder:   { name: 'Iron Girder', kind: 'linear', lenMin: 48, lenMax: 216, thick: 14, density: 0.0042, mass96: 5.64, fMax: 340, baseCost96: 60, friction: 0.45, buoyant: false, color: '#5d6b7a' },
  cable:    { name: 'Hemp Cable',  kind: 'linear', lenMin: 48, lenMax: 264, thick: 0,  density: 0,      mass96: 0,    fMax: 210, baseCost96: 25, friction: 0.2,  buoyant: false, color: '#3a2f24' },
  spring:   { name: 'Coil Spring', kind: 'linear', lenMin: 48, lenMax: 168, thick: 0,  density: 0,      mass96: 0,    fMax: 240, baseCost96: 50, friction: 0.2,  buoyant: false, color: '#c8a13a', stiffness: 0.14, damping: 0.08 },
  ballast:  { name: 'Ballast 2.5T', kind: 'module', w: 42, h: 42, density: 0.0180, mass: 31.75, fMax: Infinity, cost: 95, friction: 0.5, buoyant: false, color: '#2e3440' },
  wheel:    { name: 'Drive Wheel', kind: 'module', r: 24, density: 0.0036, mass: 6.51, fMax: 260, cost: 80, friction: 0.92, buoyant: false, color: '#c8a13a', maxOmega: 0.28 },
  thruster: { name: 'Steam Thruster', kind: 'module', w: 40, h: 22, density: 0.0040, mass: 3.52, fMax: 220, cost: 120, friction: 0.4, buoyant: false, color: '#b0663a', thrust: 0.018, fuelSec: 4.5 },
  latch:    { name: 'Release Latch', kind: 'module', r: 7, density: 0, mass: 0, fMax: 300, cost: 60, friction: 0.5, buoyant: false, color: '#d9b23a' },
  keg:      { name: 'Blasting Keg', kind: 'module', w: 30, h: 34, density: 0.0032, mass: 3.26, fMax: Infinity, cost: 90, friction: 0.5, buoyant: false, color: '#4a3220', blastRadius: 280 },
};
export const PART_ORDER = ['timber', 'girder', 'cable', 'spring', 'ballast', 'wheel', 'thruster', 'latch', 'keg'];

export function getPartSpec(id) { return PARTS_CATALOG[id] ?? null; }
export function isLinearPart(id) { return PARTS_CATALOG[id]?.kind === 'linear'; }

/** One cost rule for the whole game: linear parts by length, modules flat. */
export function computePartCost(id, lengthPx = 96) {
  const spec = PARTS_CATALOG[id];
  if (!spec) return 0;
  if (spec.kind !== 'linear') return spec.cost;
  return Math.max(15, 5 * Math.round((spec.baseCost96 * (lengthPx / 96)) / 5));
}
