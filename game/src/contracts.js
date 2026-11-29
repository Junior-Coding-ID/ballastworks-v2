// BALLASTWORKS v2 — the four contracts + Open Cove, their presets, goals and score.
// Score = 1000 + max(0, Par-Spent)*2 + round(Integrity*5) + max(0, round((ParTime-t)*30)).
// Verified: Kiln Topple 1000+510+500+243 = 2,253 at Spent 1,045, Integrity 100%, t 3.90.
//
// v2 CHANGES vs v1 (the R1 defects, fixed here):
// - Ballast Fling: the trebuchet is MIRRORED. v1 threw up-LEFT (the counterweight
//   sat on the left, the arm's release velocity pointed back over the west cliff)
//   and the counterweight could only drop ~18 px before grounding on the cliff,
//   so the cargo never left the arm tip (ALT 7.8 m was just the cargo dangling
//   from the sling at the tip's START height). v2 puts the counterweight on the
//   RIGHT (short arm up-right), the long arm starts pointing DOWN-LEFT and sweeps
//   clockwise over the top; the counterweight drops ~130 px in free air; the
//   cargo stays strapped to the tip until the arm passes the release angle and
//   is then flung up-RIGHT over the sea-stack onto the barge.
// - Tidal Pontoon: the preset is now COMPLETE — the deck runs the whole channel
//   (x 384..936) and meets the East Dock flush, so the auto-motor cart can cross
//   on its own. Channel x 360..936, dock x >= 936, goal x > 960 (no 24 px gap).
// - Cliff Vault / Kiln Topple presets are unchanged (v1 measured: vault GOAL DONE
//   2,444; kiln 96% toppled, 2,253).
import { addTerrain } from './physics.js';
import { createBlueprint, addBlueprintPart } from './blueprint.js';

const { Bodies, Body, Composite, Constraint } = window.Matter;

export const CONTRACTS = {
  fling:   { id: 'fling',   num: '01', name: 'Ballast Fling', parBudget: 1350, parTime: 12.0, preset: 'trebuchetLauncher', presetCost: 835, waterY: 600, goal: 'Fling the cargo crate from the sea-stack catapult and land it on the Beacon Barge (ALT 17.0 m).' },
  pontoon: { id: 'pontoon', num: '02', name: 'Tidal Pontoon', parBudget: 1250, parTime: 15.0, preset: 'pontoonComplete',   presetCost: 865,  waterY: 504, goal: 'Drive the ore cart across the floating pontoon to the East Dock (x > 960).' },
  vault:   { id: 'vault',   num: '03', name: 'Cliff Vault',   parBudget: 1550, parTime: 12.0, preset: 'vaultSkimmerCollapse', presetCost: 1245, waterY: 600, goal: 'Jump the gap in the 2-wheel skimmer and stop whole on the Mine Depot (x > 890).' },
  kiln:    { id: 'kiln',    num: '04', name: 'Kiln Topple',   parBudget: 1300, parTime: 12.0, preset: 'pendulumKegCrane',  presetCost: 1045, waterY: 600, goal: 'Topple >= 85% of the brick chimney below the Demolition Line (y > 456).' },
  cove:    { id: 'cove',    num: '05', name: 'Open Cove',     parBudget: Infinity, parTime: 0, preset: null, presetCost: 0, waterY: 560, goal: 'Free play: every preset, Live Grab Hand, gravity and tide controls.' },
};
export const CONTRACT_ORDER = ['fling', 'pontoon', 'vault', 'kiln', 'cove'];
export function getContract(id) { return CONTRACTS[id] ?? CONTRACTS.fling; }

/** Trebuchet geometry (all grid points, arm angle 2.45 rad):
 * Pivot P = (252, 384). Long arm 210 px points DOWN-LEFT to tip T = (90, 518);
 * short arm 168 px points UP-RIGHT to S = (381, 277) where the counterweight
 * sits. cos(2.45) = -0.770, sin(2.45) = 0.638. Release when the unwrapped arm
 * angle passes 4.35 rad (tip up, velocity up-right toward the barge).
 * v2 calibration note (sea-stack mount): the west-cliff trebuchet could
 * never reach the barge — the counterweight's energy caps the tip speed at
 * ~360 px/s (measured 4.8 px/tick), but the 811 px throw needs ~700 px/s,
 * and no sling whip materialises in this solver (swept sling rest 44..120,
 * release 4.1..4.6: release velocity stayed ~3 px/tick). So the catapult
 * moved onto the sea-stack (pivot 696,240, on a bracket from the stack top):
 * the throw is now ~370 px, the release is at 4.1 rad (the tip speed peaks
 * there, ~3.9 px/tick at 37 deg up-right; past 4.0 the counterweight's lever
 * shrinks and the arm decelerates, so a later release is SLOWER) and the
 * cargo leaves at ALT ~22 m, landing near the barge centre. The straps hold
 * the cargo to the tip UNTIL the release angle: on the sling alone the cargo
 * coasts and its speed decays from the 4.9 px/tick peak to 2.7 by 4.75 rad
 * (measured), landing on the barge's west edge; held rigidly it leaves with
 * the full tip velocity.
 * torque (r.x = 65) barely matched the arm's own weight, so the cargo side
 * dragged the arm the WRONG way (theta fell 2.45 -> 2.09, cargo slid off at
 * ALT 2.7 m). Doubling the short arm to 168 px (r.x = 129 for the outer
 * ballast, 64 for the inner one) gives ~3x the counterweight torque of the
 * cargo side. The second ballast is pinned at the arm's mid joint instead
 * of hanging from a cable — a hanging ballast swings wild and its cable
 * goes slack the moment the arm moves the wrong way. */
export const TREBUCHET = {
  pivot: { x: 696, y: 240 }, tip: { x: 534, y: 374 }, shortEnd: { x: 825, y: 133 },
  releaseAngle: 4.1, strapReleaseAngle: 4.1, slingRest: 44, cargo: { x: 545, y: 340 },
};

/** Preset blueprints: part lists only (terrain + goal objects are built in code). */
export const PRESET_BLUEPRINTS = {
  trebuchetLauncher: [
    // Sea-stack catapult: an A-frame bracket from the stack top (y=360) to
    // the pivot (696,240) — two legs + a base girder tying their feet.
    { id: 'girder', x1: 600, y1: 360, x2: 696, y2: 240 },
    { id: 'girder', x1: 648, y1: 360, x2: 696, y2: 240 },
    { id: 'girder', x1: 600, y1: 360, x2: 648, y2: 360 },
    // Throwing arm: four collinear timbers (merged into one body at compile).
    // Short end S (825,133) -> joint J (761,186) -> pivot P (696,240)
    // -> mid M (615,307) -> tip T (534,374).
    { id: 'timber', x1: 825, y1: 133, x2: 761, y2: 186 },
    { id: 'timber', x1: 761, y1: 186, x2: 696, y2: 240 },
    { id: 'timber', x1: 696, y1: 240, x2: 615, y2: 307 },
    { id: 'timber', x1: 615, y1: 307, x2: 534, y2: 374 },
    // Counterweight: one ballast pinned to the short end (r.x = 129) + one
    // pinned at the arm's mid joint (r.x = 64). No hanging cable ballast.
    { id: 'ballast', x: 825, y: 133 },
    { id: 'ballast', x: 761, y: 186 },
    // Latch pins the arm tip to the rock peg at (556, 378) until Space.
    { id: 'latch', x: 534, y: 374 },
    // Steam thruster on the arm tip, angled straight UP (angle 0): its force
    // is then tangential to the arm's swing for most of the arc (torque
    // +1.3..+3.7 per substep) instead of braking the early swing. Fires from
    // the latch release onward. The up-right angle 0.9 from the lock braked
    // the tip while it moved up-left.
    { id: 'thruster', x: 534, y: 374, angle: 0 },
    // Second steam thruster pinned at the arm's mid joint (615,307): the
    // counterweight alone caps the tip speed at ~360 px/s (energy-limited);
    // two thrusters add ~68% more swing torque.
    { id: 'thruster', x: 615, y: 307, angle: 0 },
  ],
  pontoonComplete: [
    // Floating deck, top y = 480 — FLUSH with the west cliff and the east
    // dock (both top y=480), so the ore cart rolls across with no step.
    // (The v2 deck at y=468 left a 12 px step the cart bounced off, and the
    // cart also spawned with its wheels 14 px inside the cliff, launching it
    // ~150 px into the air — measured t=30 y=321.) The deck is a bridge
    // held by the cantilever + tower, not a floater (its hull sits above the
    // waterline), so lowering it 12 px changes no buoyancy.
    { id: 'timber', x1: 384, y1: 486, x2: 576, y2: 486 },
    { id: 'timber', x1: 576, y1: 486, x2: 768, y2: 486 },
    { id: 'timber', x1: 768, y1: 486, x2: 936, y2: 486 },
    // One hull row below the deck (y 510), joints offset by 96 px so the
    // diagonals form a real truss instead of crossing mid-beam.
    { id: 'timber', x1: 384, y1: 510, x2: 480, y2: 510 },
    { id: 'timber', x1: 480, y1: 510, x2: 672, y2: 510 },
    { id: 'timber', x1: 672, y1: 510, x2: 864, y2: 510 },
    { id: 'timber', x1: 864, y1: 510, x2: 936, y2: 510 },
    // Diagonals deck <-> hull (deck joints x576/x768, hull joints x480/x672/x864).
    { id: 'timber', x1: 576, y1: 486, x2: 480, y2: 510 },
    { id: 'timber', x1: 576, y1: 486, x2: 672, y2: 510 },
    { id: 'timber', x1: 768, y1: 486, x2: 672, y2: 510 },
    { id: 'timber', x1: 768, y1: 486, x2: 864, y2: 510 },
    // Counterweight cantilever from the west cliff to the deck's west end.
    { id: 'girder', x1: 192, y1: 480, x2: 288, y2: 483 },
    { id: 'girder', x1: 288, y1: 483, x2: 384, y2: 486 },
    // Counterweight tower behind the cart's start (clear of the cart path):
    // a post + 2.5T ballast on the cliff top, guy-wired to the cantilever.
    { id: 'girder', x1: 120, y1: 480, x2: 120, y2: 384 },
    { id: 'ballast', x: 120, y: 384 },
    { id: 'cable', x1: 120, y1: 384, x2: 288, y2: 483 },
  ],
  vaultSkimmerCollapse: [
    { id: 'girder', x1: 180, y1: 500, x2: 324, y2: 500 },
    { id: 'wheel', x: 210, y: 536 },
    { id: 'wheel', x: 294, y: 536 },
    { id: 'spring', x1: 180, y1: 500, x2: 210, y2: 536 },
    { id: 'spring', x1: 324, y1: 500, x2: 294, y2: 536 },
    { id: 'thruster', x: 180, y: 500, angle: 0.9 },
    { id: 'thruster', x: 324, y: 500, angle: 0.9 },
    // No ballast on the vehicle: a 2-wheel skimmer (mass ~28.5) with two
    // thrusters has TWR ~1.30; with the 2.5T ballast aboard it was 0.75 and
    // could never stay airborne across the 336 px gorge.
    { id: 'timber', x1: 360, y1: 560, x2: 504, y2: 536 },
    { id: 'timber', x1: 360, y1: 584, x2: 504, y2: 560 },
    { id: 'timber', x1: 384, y1: 552, x2: 480, y2: 540 },
    { id: 'girder', x1: 384, y1: 584, x2: 384, y2: 656 },
    { id: 'girder', x1: 480, y1: 584, x2: 480, y2: 656 },
    { id: 'ballast', x: 480, y: 540 },
    { id: 'ballast', x: 360, y: 560 },
    { id: 'girder', x1: 144, y1: 560, x2: 360, y2: 560 },
    { id: 'timber', x1: 300, y1: 584, x2: 480, y2: 548 },
    { id: 'cable', x1: 288, y1: 560, x2: 408, y2: 544 },
    { id: 'cable', x1: 504, y1: 536, x2: 504, y2: 456 },
    { id: 'timber', x1: 288, y1: 560, x2: 372, y2: 560 },
  ],
  pendulumKegCrane: [
    // Crane shifted +90 px toward the chimney (was x500..740): the keg now
    // hangs at (830,528), ~78 px from the nearest brick, so the blast
    // (radius 280) actually displaces blocks instead of shoving air.
    { id: 'girder', x1: 590, y1: 600, x2: 650, y2: 408 },
    { id: 'girder', x1: 710, y1: 600, x2: 650, y2: 408 },
    { id: 'girder', x1: 590, y1: 408, x2: 758, y2: 408 },
    { id: 'girder', x1: 566, y1: 600, x2: 758, y2: 600 },
    { id: 'girder', x1: 590, y1: 432, x2: 590, y2: 600 },
    { id: 'timber', x1: 650, y1: 408, x2: 830, y2: 384 },
    { id: 'timber', x1: 614, y1: 600, x2: 650, y2: 504 },
    { id: 'timber', x1: 710, y1: 600, x2: 650, y2: 504 },
    { id: 'cable', x1: 830, y1: 384, x2: 830, y2: 456 },
    { id: 'ballast', x: 830, y: 456 },
    { id: 'cable', x1: 830, y1: 456, x2: 830, y2: 528 },
    { id: 'keg', x: 830, y: 528 },
    { id: 'latch', x: 740, y: 396 },
    { id: 'spring', x1: 590, y1: 408, x2: 650, y2: 456 },
  ],
};

export function presetBlueprint(contractId) {
  const c = getContract(contractId);
  const bp = createBlueprint(contractId);
  if (c.preset) for (const p of PRESET_BLUEPRINTS[c.preset]) addBlueprintPart(bp, { ...p });
  return bp;
}

/** Build terrain + goal objects for a contract; returns live handles for scoring. */
export function buildContractTerrain(state, contractId) {
  const H = {};
  if (contractId === 'fling') {
    addTerrain(state, 'cliff', 192, 628, 384, 56); // west cliff, top y=600
    addTerrain(state, 'seastack', 612, 480, 72, 240); // sea-stack x576..648, top y=360
    addTerrain(state, 'anchor', 600, 360, 20, 20); // A-frame foot peg (west leg)
    addTerrain(state, 'anchor', 648, 360, 20, 20); // A-frame foot peg (east leg)
    addTerrain(state, 'anchor', 556, 378, 20, 20); // latch rock peg by the arm tip
    // Floating Beacon Barge: buoyant timber platform + beacon mast. The
    // barge must be big enough to carry the 8.0 crate: lift max is
    // rho*A*0.0008 and the crate alone weighs almost as much as a 216x16
    // barge can lift, so a 216x16 barge sinks under the crate (measured:
    // barge sank to y684, crate slid off). A 480x28 barge (area 13440) floats
    // at 58% submersion empty and ~72% with the crate aboard, and its wide
    // beam resists the tilt from the crate's hard landing (vy ~10 px/tick).
    const barge = Bodies.rectangle(1020, 602, 480, 28, { density: 0.0014, friction: 0.9, label: 'barge' });
    barge.plugin = { part: 'barge', bw: 480, bh: 28, buoyant: true };
    Composite.add(state.world, barge);
    const mast = Bodies.rectangle(1020, 552, 10, 72, { density: 0.0014, friction: 0.6, label: 'beacon' });
    mast.plugin = { part: 'beacon', bw: 10, bh: 72, buoyant: true };
    Composite.add(state.world, mast);
    Composite.add(state.world, Constraint.create({ bodyA: barge, bodyB: mast, pointA: { x: 0, y: -8 }, pointB: { x: 0, y: 30 }, length: 0, stiffness: 0.9, label: 'pin' }));
    // Mooring: the barge is light (4.8) and an 8.0 crate landing at ~250 px/s
    // shoves it ~190 px east, out from under the cargo (measured). A mooring
    // line to a seabed anchor holds its horizontal station (a taut cable
    // pulls it back toward the anchor) while it still floats and bobs.
    const moorAnchor = Bodies.rectangle(1020, 640, 20, 20, { isStatic: true, label: 'moor-anchor' });
    moorAnchor.plugin = { scenery: 'anchor' };
    Composite.add(state.world, moorAnchor);
    const moor = Constraint.create({ bodyA: barge, pointA: { x: 0, y: 8 }, bodyB: moorAnchor, pointB: { x: 0, y: 0 }, length: 48, stiffness: 0.9, damping: 0.1, label: 'mooring' });
    moor.plugin = { rest: 48, fMax: 10000, baseStiffness: 0.9 };
    Composite.add(state.world, moor);
    state.constraints.push({ c: moor, fMax: 10000, partId: 'mooring', rest: 48, stress: 0, hold: 0, kind: 'cable' });
    H.barge = barge;
    // Cargo crate, mass 8.0, riding the trebuchet arm tip (angle = arm angle).
    const cargo = Bodies.rectangle(TREBUCHET.cargo.x, TREBUCHET.cargo.y, 36, 36, { angle: 2.45, density: 8.0 / 1296, friction: 0.9, label: 'cargo' });
    cargo.plugin = { part: 'cargo', bw: 36, bh: 36, mass: 8.0 };
    Composite.add(state.world, cargo);
    H.cargo = cargo; H.onBargeSince = 0;
  }
  if (contractId === 'pontoon') {
    addTerrain(state, 'cliff', 180, 504, 360, 48); // west cliff top y=480
    addTerrain(state, 'dock', 1108, 504, 344, 48); // east dock x936..1280, top y=480
    addTerrain(state, 'anchor', 120, 480, 20, 20); // tower foot peg
    addTerrain(state, 'anchor', 192, 480, 20, 20); // cantilever foot peg
    addTerrain(state, 'anchor', 936, 486, 20, 20); // deck east-end peg: pins the
    // pontoon's east node to the East Dock so the deck cannot sag into the
    // channel under the cart (measured: the unpinned east end sank and the
    // deck became a slide into the sea, cart flipped on the dock).
    // Ore cart, mass 16: girder chassis + 2 brass wheels, slow auto motor.
    // Spawned with the wheels' bottoms 4 px ABOVE the deck top (wheel centres
    // y=452, deck top y=480) so it drops gently. (16 px above made it worse:
    // the harder landing bounced it into a full forward roll.) The spawn MUST
    // match the pin offsets exactly (chassis 26 px above the wheels, load pin
    // points coincident) or the pins yank it at spawn. The cart starts ON the
    // deck (x450), east of the cantilever: rolling over the cantilever's 6 px
    // step launched it and flipped it on the dock.
    const chassis = Bodies.rectangle(450, 426, 120, 14, { density: 0.0042, friction: 0.45, label: 'cart' });
    chassis.plugin = { part: 'cart', bw: 120, bh: 14 };
    const w1 = Bodies.circle(420, 452, 24, { density: 0.0036, friction: 0.92, label: 'wheel' });
    w1.plugin = { part: 'wheel', bw: 48, bh: 48 };
    const w2 = Bodies.circle(480, 452, 24, { density: 0.0036, friction: 0.92, label: 'wheel' });
    w2.plugin = { part: 'wheel', bw: 48, bh: 48 };
    const load = Bodies.rectangle(450, 399, 40, 40, { density: 0.008, friction: 0.5, label: 'ore' });
    load.plugin = { part: 'ore', bw: 40, bh: 40 };
    Composite.add(state.world, [chassis, w1, w2, load]);
    // The cart's wheels are terrain bodies, not blueprint parts — register
    // them as drive wheels so the pontoon auto-motor (0.35) actually moves it.
    state.wheels.push(w1, w2);
    for (const w of [w1, w2]) {
      Composite.add(state.world, Constraint.create({ bodyA: chassis, bodyB: w, pointA: { x: w.position.x - 450, y: 26 }, pointB: { x: 0, y: 0 }, length: 0, stiffness: 0.9, label: 'pin' }));
    }
    // The ore load is pinned to the chassis at TWO points (a single pin is a
    // hinge: the load swings like a pendulum on top of the cart and tips it
    // into a forward roll — measured: the cart tumbled at ~0.1 rad/tick and
    // flew off the dock at 10 px/tick). Two pins weld it to the chassis.
    Composite.add(state.world, Constraint.create({ bodyA: chassis, bodyB: load, pointA: { x: 0, y: -7 }, pointB: { x: 0, y: 20 }, length: 0, stiffness: 0.9, label: 'pin' }));
    Composite.add(state.world, Constraint.create({ bodyA: chassis, bodyB: load, pointA: { x: 20, y: -7 }, pointB: { x: 20, y: 20 }, length: 0, stiffness: 0.9, label: 'pin' }));
    H.cart = chassis; H.cartWheels = [w1, w2];
  }
  if (contractId === 'vault') {
    addTerrain(state, 'cliff', 252, 588, 504, 56); // west ramp top y=560
    addTerrain(state, 'depot', 1060, 588, 440, 56); // east depot top y=560
  }
  if (contractId === 'kiln') {
    addTerrain(state, 'cliff', 640, 628, 1280, 56); // full ground top y=600
    addTerrain(state, 'anchor', 740, 420, 20, 20); // latch anchor peg
    addTerrain(state, 'anchor', 590, 600, 20, 20); // crane foot peg
    addTerrain(state, 'anchor', 710, 600, 20, 20); // crane foot peg
    // Brick chimney: 16 terracotta blocks in 4 tiers + dome + iron pipe.
    const blocks = [];
    const tiers = [4, 4, 4, 4];
    const widths = [264, 228, 192, 156];
    let y = 583;
    for (let t = 0; t < 4; t += 1) {
      const w = widths[t], n = tiers[t], bw = w / n;
      for (let i = 0; i < n; i += 1) {
        const b = Bodies.rectangle(852 + i * bw + bw / 2, y, bw - 3, 32, { density: 0.002, friction: 0.65, label: 'brick' });
        b.plugin = { part: 'brick', bw: bw - 3, bh: 32 };
        Composite.add(state.world, b);
        blocks.push(b);
      }
      y -= 34;
    }
    const dome = Bodies.circle(960, 430, 30, { density: 0.002, friction: 0.6, label: 'dome' });
    dome.plugin = { part: 'brick', bw: 60, bh: 60 };
    Composite.add(state.world, dome);
    blocks.push(dome);
    const pipe = Bodies.rectangle(1020, 460, 14, 120, { density: 0.003, friction: 0.5, label: 'pipe' });
    pipe.plugin = { part: 'brick', bw: 14, bh: 120 };
    Composite.add(state.world, pipe);
    blocks.push(pipe);
    H.chimney = blocks;
    H.chimneyInit = blocks.map((b) => ({ x: b.position.x, y: b.position.y }));
    H.chimneyTotalMass = blocks.reduce((s, b) => s + b.mass, 0);
  }
  if (contractId === 'cove') {
    addTerrain(state, 'cliff', 160, 588, 320, 56);
    addTerrain(state, 'dock', 1120, 588, 320, 56);
    addTerrain(state, 'island', 640, 600, 180, 32);
  }
  // Calibrated air drag on every dynamic body (terrain objects included):
  // Matter.js defaults frictionAir to 0.01, which eats 88.6% of a
  // projectile's horizontal speed at 120 Hz.
  for (const b of Composite.allBodies(state.world)) if (!b.isStatic) b.frictionAir = 0.0015;
  return H;
}

/** Strap the fling cargo to the trebuchet arm tip until the strap angle.
 * v1 put the straps in latchGroups, so they let go WITH the latch at tick 36
 * and the cargo merely dangled from the sling below the tip for the whole
 * swing. v2 keeps the straps until mid-swing (angle 3.5): the cargo rides
 * the tip rigidly, then rides the sling for the last part of the arc and
 * leaves with the tip's velocity at the late release angle.
 * Anchor math (arm angle 2.45, cos -0.770, sin 0.638; arm centre (679.5, 253.5)):
 * cargo bottom corners (542.6, 365.3) / (570.3, 342.4) strap to arm
 * top-surface points (539.6, 361.6) / (567.2, 338.7); sling tip (534, 374)
 * -> cargo centre, rest 44.
 * Must run AFTER compileBlueprintToWorld (the arm body does not exist before
 * it) — call from loadContract, not from buildContractTerrain. */
export function strapCargoToArm(state, H) {
  if (!H.cargo) return 0;
  const armRec = state.records.find((r) => r.part.id === 'timber' && r.part.x1 === 825 && r.part.x2 === 534);
  if (!armRec) return 0;
  const arm = armRec.body;
  const straps = [];
  const strapDefs = [
    { cx: 542.6, cy: 365.3, ax: 539.6, ay: 361.6 },
    { cx: 570.3, cy: 342.4, ax: 567.2, ay: 338.7 },
  ];
  for (const s of strapDefs) {
    const strap = Constraint.create({
      bodyA: H.cargo, pointA: { x: s.cx - H.cargo.position.x, y: s.cy - H.cargo.position.y },
      bodyB: arm, pointB: { x: s.ax - arm.position.x, y: s.ay - arm.position.y },
      length: 0, stiffness: 1, damping: 0.1, label: 'strap',
    });
    Composite.add(state.world, strap);
    straps.push(strap);
  }
  // Sling: a cable (rest = TREBUCHET.slingRest) from the arm tip to the
  // crate. While the straps hold the crate to the tip the sling is slack
  // (tip->crate ~36 px) and does nothing; once the straps let go mid-swing
  // it carries the crate for the last part of the arc. It lets go at the
  // release angle (see stepTick).
  const sling = Constraint.create({
    bodyA: arm, pointA: { x: TREBUCHET.tip.x - arm.position.x, y: TREBUCHET.tip.y - arm.position.y },
    bodyB: H.cargo, pointB: { x: 0, y: 0 },
    length: TREBUCHET.slingRest, stiffness: 0.9, damping: 0.1, label: 'sling',
  });
  sling.plugin = { rest: TREBUCHET.slingRest, fMax: 10000, baseStiffness: 0.9 };
  Composite.add(state.world, sling);
  const rec = { c: sling, fMax: 10000, partId: 'sling', rest: TREBUCHET.slingRest, stress: 0, hold: 0, kind: 'cable' };
  state.constraints.push(rec);
  state.slingRec = rec;
  state.cargoStraps = straps;
  state.armRec = armRec;
  state.armAngleUnwrapped = 2.45;
  state.armAnglePrev = arm.angle;
  return straps.length + 1;
}

/** Release the cargo's rigid straps (first stage). The cargo then rides only
 * the sling for the last part of the arc. (The sling does not whip in this
 * solver — swept rest 44..120, it only carries the tip's velocity — so the
 * throw's range comes from the sea-stack mount + the late, near-horizontal
 * release, not from a whip.) */
export function releaseCargoStraps(state) {
  if (!state.cargoStraps) return false;
  for (const s of state.cargoStraps) Composite.remove(state.world, s);
  state.cargoStraps = null;
  return true;
}

/** Release the cargo from the arm (sling, second stage). The cargo keeps
 * the velocity it had while riding the tip — no teleport, no velocity set. */
export function releaseCargoFromArm(state) {
  if (!state.slingRec || state.slingRec.broken) return false;
  Composite.remove(state.world, state.slingRec.c);
  state.slingRec.broken = true;
  state.events.push({ type: 'slingRelease', x: Math.round(state.armRec?.body.position.x ?? 0), y: Math.round(state.armRec?.body.position.y ?? 0) });
  return true;
}

/** Goal check per contract. Returns {done, progress, toppledPct}. */
export function evaluateContractGoal(contract, state, H) {
  if (contract.id === 'fling' && H.cargo && H.barge) {
    const on = Math.abs(H.cargo.position.x - H.barge.position.x) < 108 && Math.abs(H.cargo.position.y - H.barge.position.y) < 40;
    H.onBargeSince = on ? (H.onBargeSince ?? 0) + 1 : 0;
    const done = (H.onBargeSince ?? 0) >= 72; // 1.2 s at 60 ticks/s
    return { done, progress: Math.min(1, (H.onBargeSince ?? 0) / 72), toppledPct: 0 };
  }
  if (contract.id === 'pontoon' && H.cart) {
    // The cart must be ON the dock (x > 960, safely past the edge) and level
    // (y < 520) — not merely past x936 while falling through a water gap.
    const onDock = H.cart.position.x > 960 && H.cart.position.y < 520;
    return { done: onDock, progress: Math.max(0, Math.min(1, (H.cart.position.x - 180) / 780)), toppledPct: 0 };
  }
  if (contract.id === 'vault') {
    const chassis = state.records.find((r) => !r.broken && r.body?.plugin?.part === 'girder' && r.part.id === 'girder' && r.part.x1 === 180);
    const x = chassis?.body?.position.x ?? 0;
    const intact = Boolean(chassis);
    return { done: x > 890 && intact, progress: Math.max(0, Math.min(1, (x - 180) / 710)), toppledPct: 0 };
  }
  if (contract.id === 'kiln' && H.chimney) {
    // Toppled = mass that has actually MOVED below the line (displaced > 40 px
    // or tipped > 0.25 rad) — blocks merely resting low in the stack do not count.
    let below = 0;
    H.chimney.forEach((b, i) => {
      const init = H.chimneyInit[i];
      const moved = Math.abs(b.position.x - init.x) > 40 || Math.abs(b.position.y - init.y) > 40 || Math.abs(b.angle) > 0.25;
      if (b.position.y > 456 && moved) below += b.mass;
    });
    const pct = Math.round((below / H.chimneyTotalMass) * 100);
    return { done: pct >= 85, progress: pct / 100, toppledPct: pct };
  }
  return { done: false, progress: 0, toppledPct: 0 };
}

export function computeContractScore(contract, metrics) {
  if (!Number.isFinite(contract.parBudget)) return 0;
  return 1000
    + Math.max(0, contract.parBudget - metrics.spent) * 2
    + Math.round(metrics.integrityPct * 5)
    + Math.max(0, Math.round((contract.parTime - metrics.tClear) * 30));
}
