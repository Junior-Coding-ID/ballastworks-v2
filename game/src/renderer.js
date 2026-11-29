// BALLASTWORKS v2 — canvas 2D renderer: 7 layers, procedural material textures,
// always-on force visualisation (stress glow, torque arrows, thruster flame,
// ballistic trails, keg shockwave), in-canvas HUD (40 px) + toolbar (64 px)
// and the result card (x 485, y 52, w 310).
import { PALETTE, WORLD } from './config.js';
import { PARTS_CATALOG, PART_ORDER } from './materials.js';
import { maxStressPct } from './fracture.js';

const { Composite } = window.Matter;

/** Four offscreen CanvasPattern textures: cedar, iron girder, basalt, terracotta. */
export function buildProceduralTextures() {
  const mk = (w, h, fn) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  };
  const cedar = mk(96, 24, (g) => {
    g.fillStyle = '#b07a3e'; g.fillRect(0, 0, 96, 24);
    g.strokeStyle = 'rgba(125,84,38,0.7)'; g.lineWidth = 1.5;
    for (let y = 5; y < 24; y += 6) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(30, y - 2, 60, y + 2, 96, y); g.stroke(); }
    g.fillStyle = 'rgba(94,61,26,0.5)';
    for (let x = 12; x < 96; x += 24) { g.beginPath(); g.arc(x, 12, 2, 0, 7); g.fill(); }
  });
  const iron = mk(96, 28, (g) => {
    g.fillStyle = '#5d6b7a'; g.fillRect(0, 0, 96, 28);
    g.fillStyle = '#39434f'; g.fillRect(0, 0, 96, 4); g.fillRect(0, 24, 96, 4);
    g.fillStyle = '#c8a13a';
    for (let x = 10; x < 96; x += 24) { g.beginPath(); g.arc(x, 14, 3, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(35,44,53,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, 14); g.lineTo(96, 14); g.stroke();
  });
  const basalt = mk(128, 128, (g) => {
    g.fillStyle = '#3f4852'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#2c333c';
    for (let i = 0; i < 14; i += 1) { g.fillRect((i * 37) % 128, (i * 53) % 128, 34, 18); }
    g.strokeStyle = 'rgba(20,24,30,0.5)'; g.lineWidth = 2;
    for (let i = 0; i < 6; i += 1) { g.beginPath(); g.moveTo(0, i * 24); g.lineTo(128, i * 24 + 8); g.stroke(); }
  });
  const terracotta = mk(96, 64, (g) => {
    g.fillStyle = '#a85438'; g.fillRect(0, 0, 96, 64);
    g.fillStyle = '#7c3a24';
    for (let row = 0; row < 2; row += 1) for (let col = -1; col < 3; col += 1) g.fillRect(col * 32 + (row ? 16 : 0), row * 32, 30, 4);
    g.fillRect(0, 30, 96, 4);
  });
  return { cedar, iron, basalt, terracotta };
}

/** VFX pool: seeded particles only — no Math.random() on this path. */
export function createVfxPool(rng) {
  const pool = { rng, parts: [], rings: [], trails: {} };
  pool.burst = (kind, x, y, angle = 0) => spawnVfxBurst(pool, kind, { x, y, angle });
  return pool;
}

export function spawnVfxBurst(vfx, kind, payload) {
  const { x, y } = payload;
  const n = kind === 'blast' ? 26 : kind === 'splinters' ? 14 : kind === 'splash' ? 12 : kind === 'thrust' ? 3 : 6;
  for (let i = 0; i < n; i += 1) {
    const a = vfx.rng.range(0, Math.PI * 2);
    const sp = kind === 'thrust' ? vfx.rng.range(1, 2.5) : vfx.rng.range(1, 5);
    vfx.parts.push({ kind, x, y, vx: Math.cos(a) * sp + (kind === 'thrust' ? -Math.cos(payload.angle ?? 0) * 2 : 0), vy: Math.sin(a) * sp - (kind === 'blast' ? 1 : 0), life: kind === 'blast' ? 26 : 22, max: 26 });
  }
  if (kind === 'blast') vfx.rings.push({ x, y, r: 12, life: 20 });
  if (kind === 'snap') vfx.rings.push({ x, y, r: 6, life: 12 });
  if (vfx.parts.length > 320) vfx.parts.splice(0, vfx.parts.length - 320);
}

export function updateVfxPool(vfx, dtSec) {
  for (const p of vfx.parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= 1; }
  vfx.parts = vfx.parts.filter((p) => p.life > 0);
  for (const r of vfx.rings) { r.r += 7; r.life -= 1; }
  vfx.rings = vfx.rings.filter((r) => r.life > 0);
}

/** Toolbar button layout (shared by draw + hit-test): 9 parts + 4 utils + 3 sim. */
export function toolbarButtons(app) {
  const y = WORLD.HEIGHT - WORLD.TOOLBAR_HEIGHT + 8, h = 48;
  const btns = [];
  let x = 12;
  for (const id of PART_ORDER) {
    const spec = PARTS_CATALOG[id];
    btns.push({ id: 'part:' + id, x, y, w: 74, h, label: spec.name.split(' ')[0], sub: (spec.cost ?? spec.baseCost96) + ' Cr', active: app.ui.selected === id });
    x += 78;
  }
  x += 8;
  for (const [id, label] of [['util:del', '✕ Del'], ['util:undo', '↩ Undo'], ['util:preset', '★ Preset'], ['util:clear', '⌫ Clear']]) {
    btns.push({ id, x, y, w: 52, h, label, sub: '' }); x += 56;
  }
  x += 8;
  btns.push({ id: 'sim:mode', x, y, w: 112, h, label: app.mode === 'sim' ? '■ BUILD' : '▶ SIMULATE', sub: app.mode === 'sim' ? 'R' : 'Space', big: true }); x += 120;
  btns.push({ id: 'sim:slow', x, y, w: 58, h, label: app.slowMo ? '0.35× ON' : '0.35×', sub: 'Tab', active: app.slowMo }); x += 66;
  btns.push({ id: 'sim:reset', x, y, w: 68, h, label: '↺ Reset', sub: '', }); x += 76;
  return btns;
}

function bodyStress(state, body) {
  let m = 0;
  for (const r of state.constraints) {
    if ((r.c.bodyA === body || r.c.bodyB === body) && !r.broken) m = Math.max(m, r.stress);
  }
  return m;
}

export function renderWorldScene(ctx, app, textures) {
  const { state, contract } = app;
  const W = WORLD.WIDTH, H = WORLD.HEIGHT;
  // Layer 1 — sky, sun, clouds, lighthouse + crane silhouettes.
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, PALETTE.skyTop); sky.addColorStop(0.75, PALETTE.skyBottom); sky.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f4e9c8'; ctx.beginPath(); ctx.arc(1150, 96, 40, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.ellipse(280, 92, 90, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(720, 66, 70, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(63,72,82,0.55)';
  ctx.fillRect(60, 300, 18, 180); ctx.fillRect(78, 316, 84, 10); ctx.fillRect(146, 326, 8, 60);
  ctx.fillRect(1210, 320, 14, 160);
  // Layer 2 — build grid + LAST SNAP markers.
  if (app.mode === 'build') {
    ctx.fillStyle = 'rgba(30,36,43,0.35)';
    for (let x = 24; x < W; x += 24) for (let y = 64; y < 656; y += 24) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
    for (const m of app.blueprint.failureMarkers) {
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(m.x, m.y, 24, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ef4444'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('LAST SNAP', m.x, m.y - 30);
    }
  }
  // Layer 3 — terrain, targets, water back.
  const wave = (x) => state.waterY + 4 * Math.sin(0.018 * x + 2.2 * state.simTime);
  ctx.fillStyle = PALETTE.sea;
  ctx.beginPath(); ctx.moveTo(0, wave(0));
  for (let x = 0; x <= W; x += 32) ctx.lineTo(x, wave(x));
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  for (const b of Composite.allBodies(state.world)) drawBody(ctx, b, state, textures, app);
  for (const c of Composite.allConstraints(state.world)) drawConstraint(ctx, c, state);
  // Layer 5 — VFX + ballistic trails.
  for (const [key, trail] of Object.entries(app.vfx.trails)) {
    if (trail.length < 2) continue;
    ctx.strokeStyle = key === 'cargo' ? '#f4ead2' : '#ffd970'; ctx.lineWidth = 2; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(trail[0].x, trail[0].y);
    for (const p of trail) ctx.lineTo(p.x, p.y);
    ctx.stroke(); ctx.setLineDash([]);
  }
  for (const p of app.vfx.parts) {
    const a = Math.max(0, p.life / 26);
    ctx.fillStyle = p.kind === 'blast' ? `rgba(245,158,11,${a})` : p.kind === 'thrust' ? `rgba(249,115,22,${a})` : p.kind === 'splash' ? `rgba(191,227,240,${a})` : p.kind === 'splinters' ? `rgba(176,122,62,${a})` : `rgba(255,255,255,${a})`;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  for (const r of app.vfx.rings) {
    ctx.strokeStyle = `rgba(245,158,11,${r.life / 20})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
  }
  // Layer 6 — water front + foam.
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 16) { const y = wave(x); if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
  ctx.stroke();
  // Demolition line (Kiln Topple) at y=456: the chimney only falls 72 px to
  // the floor (y=612), so a line at y=540 could almost never be crossed.
  if (contract.id === 'kiln') {
    ctx.strokeStyle = PALETTE.green; ctx.lineWidth = 3; ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.moveTo(840, 456); ctx.lineTo(1160, 456); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.green; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('DEMOLITION LINE · ' + (app.metrics.toppledPct ?? 0) + '% CLEARED', 848, 446);
  }
  // Goal pill under the HUD: the contract's problem must read in 2 seconds.
  ctx.fillStyle = 'rgba(22,28,36,0.78)';
  ctx.font = 'italic 15px sans-serif';
  const goalText = 'GOAL: ' + contract.goal;
  const gw = ctx.measureText(goalText).width + 24;
  ctx.fillRect(16, 48, gw, 26);
  ctx.fillStyle = '#ffd970'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(goalText, 28, 62);
  if (app.mode === 'build' && app.ui.drag) drawGhost(ctx, app);
  drawHud(ctx, app);
  drawToolbar(ctx, app);
  if (app.showResult) drawResultCard(ctx, app);
}

function drawBody(ctx, b, state, textures, app) {
  const { x, y } = b.position;
  const kind = b.plugin?.scenery ?? b.plugin?.part ?? b.label;
  const w = b.plugin?.bw ?? 60, h = b.plugin?.bh ?? 16;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(b.angle);
  ctx.lineWidth = 2; ctx.strokeStyle = PALETTE.ink;
  if (kind === 'cliff' || kind === 'dock' || kind === 'seastack' || kind === 'island') {
    const pat = ctx.createPattern(textures.basalt, 'repeat');
    ctx.fillStyle = pat ?? PALETTE.basalt;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5d7a52'; ctx.fillRect(-w / 2, -h / 2, w, 8);
    ctx.restore(); return;
  }
  if (kind === 'anchor') {
    ctx.fillStyle = PALETTE.brass; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  if (kind === 'brick' || kind === 'dome' || kind === 'pipe') {
    const pat = ctx.createPattern(textures.terracotta, 'repeat');
    ctx.fillStyle = pat ?? PALETTE.terracotta;
    if (b.circleRadius) { ctx.beginPath(); ctx.arc(0, 0, b.circleRadius, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    else { ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h); }
    ctx.restore(); return;
  }
  const stress = b.plugin?.part ? bodyStress(state, b) : 0;
  const glow = stress >= 0.85 ? 'rgba(239,68,68,0.55)' : stress >= 0.65 ? 'rgba(245,158,11,0.5)' : null;
  if (b.circleRadius) {
    const r = b.circleRadius;
    if (kind === 'ballast' || kind === 'ore') {
      ctx.fillStyle = '#2e3440'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#565e6e'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#c8b98a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(kind === 'ore' ? 'ORE' : '2.5T', 0, 0);
    } else if (kind === 'wheel') {
      ctx.fillStyle = '#22262e'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = PALETTE.brass; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = PALETTE.brass;
      for (let i = 0; i < 4; i += 1) { const a = (i / 4) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4)); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      if (app.keysDown.has('a') || app.keysDown.has('d')) {
        ctx.strokeStyle = '#ffd970'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, r + 7, -0.6, 0.9); ctx.stroke();
        ctx.fillStyle = '#ffd970'; ctx.beginPath(); ctx.moveTo(Math.cos(0.9) * (r + 7), Math.sin(0.9) * (r + 7)); ctx.lineTo(Math.cos(0.9) * (r + 7) + 8, Math.sin(0.9) * (r + 7)); ctx.lineTo(Math.cos(0.9) * (r + 7), Math.sin(0.9) * (r + 7) + 8); ctx.fill();
      }
    } else if (kind === 'keg') {
      ctx.fillStyle = '#4a3220'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r - 5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#f4ead2'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✹', 0, 1);
    } else {
      ctx.fillStyle = '#888'; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore(); return;
  }
  if (kind === 'timber' || kind === 'cargo') {
    const pat = ctx.createPattern(textures.cedar, 'repeat');
    ctx.fillStyle = pat ?? PALETTE.cedar;
    ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    if (kind === 'cargo') {
      ctx.fillStyle = '#b0663a'; ctx.fillRect(-w / 2, -3, w, 6);
      ctx.fillStyle = '#f4ead2'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('CARGO', 0, -h / 2 - 10);
    }
  } else if (kind === 'girder' || kind === 'cart') {
    const pat = ctx.createPattern(textures.iron, 'repeat');
    ctx.fillStyle = pat ?? PALETTE.iron;
    ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
  } else if (kind === 'thruster') {
    ctx.fillStyle = '#b0663a'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#5e1a10'; ctx.fillRect(-w / 2 - 6, -h / 2 + 4, 8, h - 8);
    ctx.fillStyle = '#f4ead2'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('STEAM', 2, 0);
  } else if (kind === 'barge') {
    const pat = ctx.createPattern(textures.cedar, 'repeat');
    ctx.fillStyle = pat ?? PALETTE.cedar;
    ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#d9b23a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('▼ BEACON BARGE ▼', 0, -h / 2 - 8);
  } else if (kind === 'beacon') {
    ctx.fillStyle = PALETTE.gold; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#f4e9c8'; ctx.beginPath(); ctx.arc(0, -h / 2 - 8, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = '#888'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeRect(-w / 2, -h / 2, w, h);
  }
  if (glow) {
    ctx.fillStyle = glow; ctx.fillRect(-w / 2, -h / 2, w, h);
    if (stress >= 0.85) {
      ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-w / 4, -h / 2); ctx.lineTo(0, h / 2); ctx.lineTo(w / 4, -h / 2); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawConstraint(ctx, c, state) {
  if (!c.bodyA || !c.bodyB) return;
  const pt = (body, p) => ({ x: body.position.x + p.x, y: body.position.y + p.y });
  const a = pt(c.bodyA, c.pointA ?? { x: 0, y: 0 }), b = pt(c.bodyB, c.pointB ?? { x: 0, y: 0 });
  if (c.label === 'pin' || c.label === 'axle') {
    ctx.fillStyle = '#1e242b'; ctx.beginPath(); ctx.arc((a.x + b.x) / 2, (a.y + b.y) / 2, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8e0c8'; ctx.beginPath(); ctx.arc((a.x + b.x) / 2, (a.y + b.y) / 2, 2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (c.label === 'latch') {
    ctx.fillStyle = '#d9b23a'; ctx.beginPath(); ctx.arc((a.x + b.x) / 2, (a.y + b.y) / 2, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1e242b'; ctx.lineWidth = 2; ctx.stroke();
    return;
  }
  if (c.label === 'spring') {
    ctx.strokeStyle = '#c8a13a'; ctx.lineWidth = 3; ctx.beginPath();
    const n = 8;
    for (let i = 0; i <= n; i += 1) {
      const t = i / n, px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t + (i % 2 ? -6 : 6) * (i > 0 && i < n ? 1 : 0);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke(); return;
  }
  if (c.label === 'cable') {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    ctx.strokeStyle = '#3a2f24'; ctx.lineWidth = 3; ctx.beginPath();
    if (dist < (c.length ?? 0) - 4) {
      const mx = (a.x + b.x) / 2, my = Math.max(a.y, b.y) + 14;
      ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y);
    } else { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    ctx.stroke();
  }
}

function drawGhost(ctx, app) {
  const d = app.ui.drag;
  if (!d) return;
  const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
  const spec = PARTS_CATALOG[app.ui.selected];
  ctx.save();
  ctx.strokeStyle = '#2e7d46'; ctx.fillStyle = 'rgba(46,125,70,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(d.x1, d.y1); ctx.lineTo(d.x2, d.y2); ctx.stroke();
  ctx.beginPath(); ctx.arc(d.x2, d.y2, 5, 0, Math.PI * 2); ctx.fill();
  const meters = (len / 24).toFixed(1);
  const cost = spec?.kind === 'linear' ? Math.max(15, 5 * Math.round((spec.baseCost96 * (len / 96)) / 5)) : (spec?.cost ?? 0);
  const label = `${Math.round(len)}px (${meters}m) · ${cost} Cr · ${d.snapped ? 'SNAP' : 'GRID'}`;
  ctx.font = 'bold 16px sans-serif';
  const w = ctx.measureText(label).width + 20;
  ctx.fillStyle = 'rgba(22,28,36,0.88)'; ctx.fillRect(d.x2 + 12, d.y2 - 34, w, 28);
  ctx.fillStyle = '#ffd970'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, d.x2 + 22, d.y2 - 19);
  ctx.restore();
}

function drawHud(ctx, app) {
  const { contract, metrics } = app;
  ctx.fillStyle = '#f4ead2'; ctx.fillRect(0, 0, WORLD.WIDTH, WORLD.HUD_HEIGHT);
  ctx.fillStyle = '#1e242b';
  ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const left = `BALLASTWORKS · ${contract.num} ${contract.name.toUpperCase()} · BUDGET ${metrics.spent}/${Number.isFinite(contract.parBudget) ? contract.parBudget : '∞'} Cr`;
  ctx.fillText(left, 14, 21);
  const stress = maxStressPct(app.state);
  ctx.fillStyle = stress >= 85 ? '#ef4444' : stress >= 65 ? '#f59e0b' : '#1e242b';
  ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'right';
  let right = `STRESS ${stress}%`;
  if (metrics.alt !== null && metrics.alt !== undefined) right += ` · ALT ${metrics.alt.toFixed(1)}m`;
  right += ` · ${app.mode === 'sim' ? 'SIMULATE' : 'BUILD'} · SCORE ${metrics.score}`;
  if (app.slowMo) right += ' · 0.35×';
  ctx.fillText(right, WORLD.WIDTH - 14, 21);
  ctx.fillStyle = '#8a6d3a'; ctx.fillRect(0, 40, WORLD.WIDTH, 2);
}

function drawToolbar(ctx, app) {
  const y0 = WORLD.HEIGHT - WORLD.TOOLBAR_HEIGHT;
  ctx.fillStyle = '#f4ead2'; ctx.fillRect(0, y0, WORLD.WIDTH, WORLD.TOOLBAR_HEIGHT);
  ctx.fillStyle = '#8a6d3a'; ctx.fillRect(0, y0, WORLD.WIDTH, 2);
  for (const b of toolbarButtons(app)) {
    ctx.fillStyle = b.active ? '#1e242b' : b.big ? '#2e6f8e' : '#fff8e6';
    ctx.strokeStyle = '#8a6d3a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = b.active ? '#f4ead2' : b.big ? '#fff' : '#1e242b';
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + (b.sub ? 17 : 24));
    if (b.sub) { ctx.font = '11px sans-serif'; ctx.fillStyle = b.active ? '#d9c98f' : '#6b5a49'; ctx.fillText(b.sub, b.x + b.w / 2, b.y + 35); }
  }
}

function drawResultCard(ctx, app) {
  const m = app.metrics;
  const x = 485, y = 52, w = 310, h = 168;
  ctx.fillStyle = 'rgba(22,28,36,0.88)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#d9b23a'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#f4ead2'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('CONTRACT COMPLETE', x + 16, y + 26);
  ctx.fillStyle = '#ffd970'; ctx.font = 'bold 22px sans-serif';
  ctx.fillText('★'.repeat(m.stars ?? 3), x + 16, y + 54);
  ctx.fillStyle = '#f4ead2'; ctx.font = 'bold 17px sans-serif';
  ctx.fillText(`TOPPLED ${m.toppledPct ?? 0}%`, x + 16, y + 84);
  ctx.font = '16px sans-serif';
  ctx.fillText(`BUDGET ${m.spent}/${app.contract.parBudget} Cr`, x + 16, y + 110);
  ctx.font = 'bold 24px sans-serif'; ctx.fillStyle = '#ffd970';
  ctx.fillText(`SCORE ${m.score.toLocaleString('en-US')}`, x + 16, y + 142);
}
