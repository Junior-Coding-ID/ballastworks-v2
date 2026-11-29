// BALLASTWORKS v2 — the blueprint: what the player (or a preset) has built,
// before physics compiles it. Parts live on the 24 px grid; endpoints snap to
// the grid or to a shared rivet node within 18 px, so joined parts share a node.
import { WORLD } from './config.js';
import { computePartCost, isLinearPart } from './materials.js';

export function createBlueprint(contractId) {
  return { contractId, parts: [], spent: 0, failureMarkers: [], undoStack: [], redoStack: [] };
}

/** Snap a point to the grid, or to an existing part endpoint within SNAP_RADIUS_PX. */
export function snapToGridOrNode(bp, x, y) {
  let best = null;
  for (const p of bp.parts) {
    for (const pt of endpointsOf(p)) {
      const d = Math.hypot(pt.x - x, pt.y - y);
      if (d <= WORLD.SNAP_RADIUS_PX && (best === null || d < best.d)) best = { d, x: pt.x, y: pt.y };
    }
  }
  if (best) return { x: best.x, y: best.y, snapped: true };
  return {
    x: Math.round(x / WORLD.GRID_SIZE) * WORLD.GRID_SIZE,
    y: Math.round(y / WORLD.GRID_SIZE) * WORLD.GRID_SIZE,
    snapped: false,
  };
}

export function endpointsOf(part) {
  if (isLinearPart(part.id)) return [{ x: part.x1, y: part.y1 }, { x: part.x2, y: part.y2 }];
  return [{ x: part.x, y: part.y }];
}

export function partLength(part) {
  return isLinearPart(part.id) ? Math.hypot(part.x2 - part.x1, part.y2 - part.y1) : 0;
}

/** Add a part; returns the part record (with its cost) or null when invalid. */
export function addBlueprintPart(bp, spec) {
  const len = spec.id && isLinearPart(spec.id) ? Math.hypot(spec.x2 - spec.x1, spec.y2 - spec.y1) : 0;
  const cost = computePartCost(spec.id, len || 96);
  const part = { ...spec, cost, uid: bp.parts.length + 1 };
  pushUndoSnapshot(bp);
  bp.parts.push(part);
  bp.spent += cost;
  return part;
}

/** Remove the part whose endpoint / centre is nearest (x, y) within 30 px. */
export function removeBlueprintPartAt(bp, x, y) {
  let best = null, bestD = 30;
  for (const p of bp.parts) {
    for (const pt of endpointsOf(p)) {
      const d = Math.hypot(pt.x - x, pt.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    const cx = p.x ?? (p.x1 + p.x2) / 2, cy = p.y ?? (p.y1 + p.y2) / 2;
    const dc = Math.hypot(cx - x, cy - y);
    if (dc < bestD) { bestD = dc; best = p; }
  }
  if (!best) return null;
  pushUndoSnapshot(bp);
  bp.parts = bp.parts.filter((p) => p !== best);
  bp.spent = Math.max(0, bp.spent - best.cost);
  return best;
}

export function pushUndoSnapshot(bp) {
  bp.undoStack.push(JSON.stringify({ parts: bp.parts, spent: bp.spent }));
  if (bp.undoStack.length > 40) bp.undoStack.shift();
  bp.redoStack = [];
}

export function undoBlueprint(bp) {
  if (!bp.undoStack.length) return false;
  bp.redoStack.push(JSON.stringify({ parts: bp.parts, spent: bp.spent }));
  const s = JSON.parse(bp.undoStack.pop());
  bp.parts = s.parts; bp.spent = s.spent;
  return true;
}

/** Mark where the last fracture happened (LAST SNAP, dashed red circle, r 24). */
export function recordFailureMarker(bp, x, y) {
  bp.failureMarkers = [{ x, y, tick: Date.now() }];
}
