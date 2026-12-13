// Lantern Labyrinth — all canvas drawing.
//
// Layout (1280x800 design space): a HUD strip across the top, the maze on
// the left, and a side panel on the right holding the fog-of-war minimap,
// the objective, a compass dial (once found) and a legend. Everything is
// drawn with canvas paths — no images, no fonts to load — in a warm lantern
// palette: deep plum-brown stone, terracotta walls, amber light.

import { DIR, xyOf, edgeKey } from './maze-gen.js';

export const VIEW = {
  w: 1280,
  h: 800,
  hudH: 62,
  mazeX: 24,
  mazeY: 78,
  mazeW: 884,
  mazeH: 698,
  panelX: 928,
  panelY: 78,
  panelW: 328,
  panelH: 698,
};

const C = {
  bg: '#171021',
  bgGlow: '#241433',
  panel: '#211631',
  panelEdge: '#4a3066',
  floorA: '#2c1f3d',
  floorB: '#332544',
  floorSeen: '#3d2b52',
  wall: '#a85a2a',
  wallHi: '#e09a4e',
  wallDark: '#6e3a1a',
  ink: '#f7ead2',
  dim: '#c9b48f',
  faint: '#8d7aa8',
  gold: '#ffc94d',
  amber: '#ff9d2e',
  exit: '#7dffb0',
  exitDeep: '#1d7a4a',
  red: '#ff6b5e',
  teal: '#3ec6b8',
};

export function mazeGeometry(maze) {
  const cell = Math.min(VIEW.mazeW / maze.cols, VIEW.mazeH / maze.rows);
  const w = cell * maze.cols;
  const h = cell * maze.rows;
  return {
    cell,
    ox: VIEW.mazeX + (VIEW.mazeW - w) / 2,
    oy: VIEW.mazeY + (VIEW.mazeH - h) / 2,
    w,
    h,
  };
}

export function cellCenter(geo, x, y) {
  return { x: geo.ox + (x + 0.5) * geo.cell, y: geo.oy + (y + 0.5) * geo.cell };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 16, color = C.ink, align = 'left', font = 'system-ui, sans-serif', weight = '600' } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// ---------------------------------------------------------------- maze floor
function drawFloor(ctx, state, geo) {
  const { maze } = state;
  ctx.fillStyle = '#120a1c';
  roundRect(ctx, geo.ox - 10, geo.oy - 10, geo.w + 20, geo.h + 20, 14);
  ctx.fill();
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      const seen = state.explored.has(i);
      ctx.fillStyle = seen ? C.floorSeen : ((x + y) % 2 ? C.floorA : C.floorB);
      ctx.fillRect(geo.ox + x * geo.cell, geo.oy + y * geo.cell, geo.cell + 0.5, geo.cell + 0.5);
      // Deterministic stone speckle so floors read as worn flagstones, not
      // flat colour. A tiny integer hash per cell keeps it stable per frame.
      let h = (i * 2654435761) >>> 0;
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      for (let k = 0; k < 3; k++) {
        h = (h * 1664525 + 1013904223) >>> 0;
        const sx = geo.ox + x * geo.cell + ((h >> 8) % 80) / 100 * geo.cell + geo.cell * 0.1;
        const sy = geo.oy + y * geo.cell + ((h >> 18) % 80) / 100 * geo.cell + geo.cell * 0.1;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1, geo.cell * 0.022), 0, Math.PI * 2);
        ctx.fill();
      }
      // Hairline grout between flagstones.
      ctx.strokeStyle = 'rgba(10,6,20,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(geo.ox + x * geo.cell + 0.5, geo.oy + y * geo.cell + 0.5, geo.cell - 1, geo.cell - 1);
    }
  }
  // Faint footprints where the player has actually walked.
  ctx.fillStyle = 'rgba(255,201,77,0.20)';
  for (const i of state.visited) {
    const { x, y } = xyOf(maze, i);
    const c = cellCenter(geo, x, y);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(2, geo.cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  // Start marker.
  const s = cellCenter(geo, 0, 0);
  ctx.strokeStyle = 'rgba(247,234,210,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s.x, s.y, geo.cell * 0.30, 0, Math.PI * 2);
  ctx.stroke();
  text(ctx, 'START', s.x, s.y + geo.cell * 0.44, { size: Math.max(9, geo.cell * 0.20), color: C.dim, align: 'center' });
}

function drawWalls(ctx, state, geo) {
  const { maze } = state;
  const t = Math.max(5, geo.cell * 0.17);
  const seg = (x1, y1, x2, y2) => {
    ctx.strokeStyle = C.wallDark;
    ctx.lineWidth = t + 3;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = C.wall;
    ctx.lineWidth = t;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = C.wallHi;
    ctx.lineWidth = Math.max(1.5, t * 0.32);
    ctx.beginPath(); ctx.moveTo(x1, y1 - t * 0.22); ctx.lineTo(x2, y2 - t * 0.22); ctx.stroke();
  };
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      const px = geo.ox + x * geo.cell;
      const py = geo.oy + y * geo.cell;
      if (maze.walls[i] & DIR.N.bit) seg(px, py, px + geo.cell, py);
      if (maze.walls[i] & DIR.W.bit) seg(px, py, px, py + geo.cell);
      if (x === maze.cols - 1 && (maze.walls[i] & DIR.E.bit)) seg(px + geo.cell, py, px + geo.cell, py + geo.cell);
      if (y === maze.rows - 1 && (maze.walls[i] & DIR.S.bit)) seg(px, py + geo.cell, px + geo.cell, py + geo.cell);
    }
  }
}

// ------------------------------------------------------------------- pickups
function drawKey(ctx, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.6);
  ctx.strokeStyle = C.gold;
  ctx.fillStyle = C.gold;
  ctx.lineWidth = s * 0.16;
  ctx.beginPath(); ctx.arc(-s * 0.28, 0, s * 0.30, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 0.62, 0); ctx.stroke();
  ctx.fillRect(s * 0.40, 0, s * 0.13, s * 0.30);
  ctx.fillRect(s * 0.58, 0, s * 0.13, s * 0.24);
  ctx.restore();
}

function drawOilFlask(ctx, cx, cy, s, pulse) {
  ctx.save();
  ctx.translate(cx, cy + Math.sin(pulse) * s * 0.05);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.15);
  glow.addColorStop(0, 'rgba(255,157,46,0.45)');
  glow.addColorStop(1, 'rgba(255,157,46,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, s * 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a4a16';
  ctx.fillRect(-s * 0.12, -s * 0.52, s * 0.24, s * 0.20);
  ctx.fillStyle = 'rgba(255,180,84,0.92)';
  ctx.beginPath();
  ctx.moveTo(-s * 0.14, -s * 0.34);
  ctx.quadraticCurveTo(-s * 0.42, -s * 0.05, -s * 0.36, s * 0.28);
  ctx.quadraticCurveTo(-s * 0.30, s * 0.52, 0, s * 0.52);
  ctx.quadraticCurveTo(s * 0.30, s * 0.52, s * 0.36, s * 0.28);
  ctx.quadraticCurveTo(s * 0.42, -s * 0.05, s * 0.14, -s * 0.34);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,240,200,0.85)';
  ctx.beginPath(); ctx.arc(-s * 0.13, s * 0.05, s * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawCompassItem(ctx, cx, cy, s, pulse) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(pulse * 0.7) * 0.25);
  ctx.fillStyle = '#2a1c40';
  ctx.strokeStyle = C.teal;
  ctx.lineWidth = s * 0.10;
  ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.red;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.38); ctx.lineTo(s * 0.12, 0); ctx.lineTo(-s * 0.12, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.38); ctx.lineTo(s * 0.12, 0); ctx.lineTo(-s * 0.12, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawItems(ctx, state, geo) {
  const { maze } = state;
  const s = geo.cell * 0.62;
  for (const i of maze.oils) {
    const { x, y } = xyOf(maze, i);
    const c = cellCenter(geo, x, y);
    drawOilFlask(ctx, c.x, c.y, s, state.now * 3 + i);
  }
  for (const i of maze.keys) {
    const { x, y } = xyOf(maze, i);
    const c = cellCenter(geo, x, y);
    const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, geo.cell * 0.7);
    glow.addColorStop(0, 'rgba(255,201,77,0.40)');
    glow.addColorStop(1, 'rgba(255,201,77,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y, geo.cell * 0.7, 0, Math.PI * 2); ctx.fill();
    drawKey(ctx, c.x, c.y, s);
  }
  if (maze.compass >= 0) {
    const { x, y } = xyOf(maze, maze.compass);
    const c = cellCenter(geo, x, y);
    drawCompassItem(ctx, c.x, c.y, s, state.now * 2);
  }
}

function drawDoors(ctx, state, geo) {
  const { maze } = state;
  for (const door of maze.doors) {
    const a = xyOf(maze, door.a);
    const b = xyOf(maze, door.b);
    const ca = cellCenter(geo, a.x, a.y);
    const cb = cellCenter(geo, b.x, b.y);
    const mx = (ca.x + cb.x) / 2;
    const my = (ca.y + cb.y) / 2;
    const vertical = a.x !== b.x; // gate spans vertically when crossing E/W
    const len = geo.cell * 0.96;
    ctx.save();
    ctx.translate(mx, my);
    if (!vertical) ctx.rotate(Math.PI / 2);
    if (door.locked) {
      ctx.fillStyle = '#4a2c14';
      ctx.fillRect(-geo.cell * 0.13, -len / 2, geo.cell * 0.26, len);
      ctx.fillStyle = '#8a8f9e';
      for (let k = -2; k <= 2; k++) {
        ctx.fillRect(-geo.cell * 0.045, k * len * 0.19 - geo.cell * 0.035, geo.cell * 0.09, geo.cell * 0.07);
      }
      ctx.strokeStyle = '#c7ccd9';
      ctx.lineWidth = Math.max(2, geo.cell * 0.06);
      ctx.strokeRect(-geo.cell * 0.13, -len / 2, geo.cell * 0.26, len);
      // Padlock.
      ctx.fillStyle = C.gold;
      roundRect(ctx, -geo.cell * 0.17, -geo.cell * 0.05, geo.cell * 0.34, geo.cell * 0.30, 4);
      ctx.fill();
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = Math.max(2.5, geo.cell * 0.07);
      ctx.beginPath(); ctx.arc(0, -geo.cell * 0.05, geo.cell * 0.13, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#5a3a08';
      ctx.beginPath(); ctx.arc(0, geo.cell * 0.09, geo.cell * 0.055, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,201,77,0.16)';
      ctx.fillRect(-geo.cell * 0.10, -len / 2, geo.cell * 0.20, len);
      text(ctx, 'OPEN', 0, 0, { size: Math.max(8, geo.cell * 0.18), color: 'rgba(255,220,150,0.8)', align: 'center' });
    }
    ctx.restore();
  }
}

function drawExit(ctx, state, geo, aboveDarkness) {
  const { maze } = state;
  const e = xyOf(maze, maze.exit);
  const c = cellCenter(geo, e.x, e.y);
  const pulse = 0.5 + 0.5 * Math.sin(state.now * 3.2);
  const r = geo.cell * (1.15 + pulse * 0.35);
  const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r * 1.9);
  glow.addColorStop(0, `rgba(125,255,176,${aboveDarkness ? 0.55 : 0.75})`);
  glow.addColorStop(0.45, 'rgba(60,220,140,0.28)');
  glow.addColorStop(1, 'rgba(60,220,140,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(c.x, c.y, r * 1.9, 0, Math.PI * 2); ctx.fill();
  if (aboveDarkness) return; // beacon glow only; the portal itself is below

  // Portal arch.
  const w = geo.cell * 0.72;
  const h = geo.cell * 0.86;
  ctx.fillStyle = C.exitDeep;
  ctx.beginPath();
  ctx.moveTo(c.x - w / 2, c.y + h / 2);
  ctx.lineTo(c.x - w / 2, c.y - h * 0.08);
  ctx.quadraticCurveTo(c.x, c.y - h * 0.72, c.x + w / 2, c.y - h * 0.08);
  ctx.lineTo(c.x + w / 2, c.y + h / 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b8ffd2';
  const w2 = w * 0.68;
  const h2 = h * 0.82;
  ctx.beginPath();
  ctx.moveTo(c.x - w2 / 2, c.y + h / 2);
  ctx.lineTo(c.x - w2 / 2, c.y - h2 * 0.05);
  ctx.quadraticCurveTo(c.x, c.y - h2 * 0.70, c.x + w2 / 2, c.y - h2 * 0.05);
  ctx.lineTo(c.x + w2 / 2, c.y + h / 2);
  ctx.closePath(); ctx.fill();
  // Star.
  ctx.fillStyle = '#0d5c33';
  ctx.save();
  ctx.translate(c.x, c.y + geo.cell * 0.02);
  ctx.rotate(state.now * 0.8);
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const rad = k % 2 ? geo.cell * 0.10 : geo.cell * 0.24;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, 'EXIT', c.x, c.y - geo.cell * 0.62, {
    size: Math.max(11, geo.cell * 0.30), color: C.exit, align: 'center', weight: '800',
  });
}

function drawPlayer(ctx, state, geo) {
  const p = state.player;
  let cx = geo.ox + (p.px + 0.5) * geo.cell;
  let cy = geo.oy + (p.py + 0.5) * geo.cell;
  if (p.bumpT > 0) {
    const k = Math.sin((p.bumpT / 0.18) * Math.PI) * geo.cell * 0.13;
    cx += p.bumpDir.dx * k;
    cy += p.bumpDir.dy * k;
  }
  const bob = p.moving ? Math.abs(Math.sin(state.now * 14)) * geo.cell * 0.05 : Math.sin(state.now * 2.2) * geo.cell * 0.02;
  cy -= bob;
  const s = geo.cell;

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.40, s * 0.26, s * 0.10, 0, 0, Math.PI * 2); ctx.fill();
  // Cloak.
  ctx.fillStyle = '#b8432f';
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.42);
  ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.10, cx + s * 0.30, cy + s * 0.38);
  ctx.quadraticCurveTo(cx, cy + s * 0.48, cx - s * 0.30, cy + s * 0.38);
  ctx.quadraticCurveTo(cx - s * 0.34, cy - s * 0.10, cx, cy - s * 0.42);
  ctx.fill();
  ctx.fillStyle = '#8f3122';
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.42);
  ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.10, cx + s * 0.30, cy + s * 0.38);
  ctx.quadraticCurveTo(cx + s * 0.08, cy + s * 0.42, cx + s * 0.05, cy - s * 0.30);
  ctx.closePath(); ctx.fill();
  // Face in the hood.
  ctx.fillStyle = '#ffd9b0';
  ctx.beginPath(); ctx.arc(cx, cy - s * 0.20, s * 0.185, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#33241a';
  const look = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[p.face] || [0, 1];
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * s * 0.07 + look[0] * s * 0.03, cy - s * 0.20 + look[1] * s * 0.03, s * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
  // Lantern, held out to the facing side.
  const lx = cx + look[0] * s * 0.34 + (look[1] !== 0 ? s * 0.30 : 0);
  const ly = cy + s * 0.10 + look[1] * s * 0.16;
  const flicker = 0.85 + 0.15 * Math.sin(state.now * 11) * Math.sin(state.now * 5.3);
  const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, s * 1.25);
  glow.addColorStop(0, `rgba(255,190,80,${0.65 * flicker})`);
  glow.addColorStop(1, 'rgba(255,157,46,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(lx, ly, s * 1.25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5a3a14';
  ctx.lineWidth = Math.max(2, s * 0.05);
  ctx.strokeRect(lx - s * 0.11, ly - s * 0.15, s * 0.22, s * 0.30);
  ctx.fillStyle = `rgba(255,214,110,${flicker})`;
  ctx.fillRect(lx - s * 0.08, ly - s * 0.11, s * 0.16, s * 0.22);
  ctx.beginPath(); ctx.arc(lx, ly - s * 0.20, s * 0.07, Math.PI, 0); ctx.stroke();
}

function drawDarkness(ctx, state, geo) {
  if (state.screen === 'start') return;
  const p = state.player;
  const cx = geo.ox + (p.px + 0.5) * geo.cell;
  const cy = geo.oy + (p.py + 0.5) * geo.cell;
  const oilFrac = Math.max(0, Math.min(1, state.oil / 100));
  const radius = geo.cell * (2.1 + oilFrac * 3.9);
  const grad = ctx.createRadialGradient(cx, cy, radius * 0.35, cx, cy, radius);
  grad.addColorStop(0, 'rgba(10,6,20,0)');
  grad.addColorStop(0.75, 'rgba(10,6,20,0.28)');
  grad.addColorStop(1, 'rgba(8,4,18,0.66)');
  ctx.save();
  ctx.beginPath();
  ctx.rect(geo.ox - 10, geo.oy - 10, geo.w + 20, geo.h + 20);
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(geo.ox - 10, geo.oy - 10, geo.w + 20, geo.h + 20);
  // Warm pool of light at the centre.
  const warm = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.8);
  warm.addColorStop(0, 'rgba(255,180,80,0.16)');
  warm.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(geo.ox - 10, geo.oy - 10, geo.w + 20, geo.h + 20);
  ctx.restore();
}

// ----------------------------------------------------------------------- HUD
function hudStat(ctx, label, value, x, color = C.ink) {
  text(ctx, label, x, 20, { size: 11, color: C.faint, weight: '700' });
  text(ctx, value, x, 43, { size: 21, color, weight: '800' });
}

function drawHud(ctx, state) {
  ctx.fillStyle = 'rgba(24,15,38,0.92)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.hudH);
  ctx.fillStyle = C.panelEdge;
  ctx.fillRect(0, VIEW.hudH - 2, VIEW.w, 2);

  text(ctx, '🏮 Lantern Labyrinth', 24, 32, {
    size: 23, color: C.gold, font: 'Georgia, serif', weight: '700',
  });
  hudStat(ctx, 'LEVEL', String(state.level), 330);
  hudStat(ctx, 'TIME', fmtTime(state.time), 430);
  hudStat(ctx, 'STEPS', String(state.steps), 545);
  hudStat(ctx, 'SCORE', String(state.liveScore), 650, C.gold);

  // Keys held.
  text(ctx, 'KEYS', 760, 20, { size: 11, color: C.faint, weight: '700' });
  if (state.keysHeld === 0) {
    text(ctx, '—', 760, 43, { size: 20, color: C.faint });
  } else {
    for (let k = 0; k < state.keysHeld; k++) drawKey(ctx, 778 + k * 34, 43, 30);
  }

  // Oil gauge.
  const gx = 900;
  const gw = 300;
  text(ctx, 'LANTERN OIL', gx, 20, { size: 11, color: C.faint, weight: '700' });
  text(ctx, `${Math.ceil(state.oil)}%`, gx + gw, 20, {
    size: 13, color: state.oil < 25 ? C.red : C.dim, align: 'right', weight: '800',
  });
  ctx.fillStyle = '#120a1e';
  roundRect(ctx, gx, 32, gw, 18, 9); ctx.fill();
  const frac = Math.max(0, Math.min(1, state.oil / 100));
  const grad = ctx.createLinearGradient(gx, 0, gx + gw, 0);
  grad.addColorStop(0, state.oil < 25 ? '#ff5e4d' : '#ff9d2e');
  grad.addColorStop(1, '#ffd166');
  ctx.fillStyle = grad;
  if (frac > 0.01) {
    roundRect(ctx, gx + 2, 34, (gw - 4) * frac, 14, 7); ctx.fill();
  }
  ctx.strokeStyle = C.panelEdge;
  ctx.lineWidth = 1.5;
  roundRect(ctx, gx, 32, gw, 18, 9); ctx.stroke();
}

// ---------------------------------------------------------------- side panel
function drawMinimap(ctx, state) {
  const { maze } = state;
  const px = VIEW.panelX;
  const py = VIEW.panelY;
  ctx.fillStyle = C.panel;
  roundRect(ctx, px, py, VIEW.panelW, VIEW.panelH, 14); ctx.fill();
  ctx.strokeStyle = C.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, px, py, VIEW.panelW, VIEW.panelH, 14); ctx.stroke();

  text(ctx, 'MAP — explored passages', px + 18, py + 26, { size: 15, color: C.ink, weight: '800' });
  const exploredPct = Math.round((state.explored.size / (maze.cols * maze.rows)) * 100);
  text(ctx, `${exploredPct}% charted`, px + VIEW.panelW - 18, py + 26, {
    size: 13, color: C.teal, align: 'right', weight: '700',
  });

  const mapW = VIEW.panelW - 36;
  const mapH = 300;
  const cell = Math.min(mapW / maze.cols, mapH / maze.rows);
  const ox = px + (VIEW.panelW - cell * maze.cols) / 2;
  const oy = py + 46;

  ctx.fillStyle = '#120a1e';
  roundRect(ctx, ox - 6, oy - 6, cell * maze.cols + 12, cell * maze.rows + 12, 8); ctx.fill();

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      if (!state.explored.has(i)) continue; // fog of war: uncharted stays dark
      ctx.fillStyle = state.visited.has(i) ? '#57407a' : '#3d2b58';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  }
  // Walls of charted cells.
  ctx.strokeStyle = '#d98a44';
  ctx.lineWidth = Math.max(1.6, cell * 0.16);
  ctx.lineCap = 'round';
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const i = y * maze.cols + x;
      if (!state.explored.has(i)) continue;
      const cx = ox + x * cell;
      const cy = oy + y * cell;
      ctx.beginPath();
      if (maze.walls[i] & DIR.N.bit) { ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); }
      if (maze.walls[i] & DIR.W.bit) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); }
      if (x === maze.cols - 1 && (maze.walls[i] & DIR.E.bit)) { ctx.moveTo(cx + cell, cy); ctx.lineTo(cx + cell, cy + cell); }
      if (y === maze.rows - 1 && (maze.walls[i] & DIR.S.bit)) { ctx.moveTo(cx, cy + cell); ctx.lineTo(cx + cell, cy + cell); }
      ctx.stroke();
    }
  }
  // Charted pickups.
  for (const i of maze.keys) {
    if (!state.explored.has(i)) continue;
    const { x, y } = xyOf(maze, i);
    ctx.fillStyle = C.gold;
    ctx.beginPath(); ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, Math.max(2.5, cell * 0.20), 0, Math.PI * 2); ctx.fill();
  }
  for (const i of maze.oils) {
    if (!state.explored.has(i)) continue;
    const { x, y } = xyOf(maze, i);
    ctx.fillStyle = C.amber;
    ctx.beginPath(); ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, Math.max(2, cell * 0.16), 0, Math.PI * 2); ctx.fill();
  }
  // Exit star: charted, or always once the compass is found.
  if (state.explored.has(maze.exit) || state.hasCompass) {
    const e = xyOf(maze, maze.exit);
    const cx = ox + (e.x + 0.5) * cell;
    const cy = oy + (e.y + 0.5) * cell;
    ctx.fillStyle = C.exit;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2 - Math.PI / 2;
      const rad = k % 2 ? cell * 0.18 : cell * 0.42;
      if (k === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // Player.
  const p = state.player;
  ctx.fillStyle = '#fff3d6';
  ctx.strokeStyle = C.red;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (p.px + 0.5) * cell, oy + (p.py + 0.5) * cell, Math.max(3.5, cell * 0.30), 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();

  return { bottom: oy + cell * maze.rows + 14 };
}

function drawPanelText(ctx, state, top) {
  const px = VIEW.panelX;
  let y = top + 16;
  const locked = state.maze.doors.filter((d) => d.locked).length;
  text(ctx, 'OBJECTIVE', px + 18, y, { size: 12, color: C.faint, weight: '800' });
  y += 24;
  const lines = locked > 0
    ? ['Find a brass key, unlock the', 'barred door, reach the glowing EXIT.']
    : ['The way is open — reach the', 'glowing EXIT before the oil dies.'];
  for (const line of lines) {
    text(ctx, line, px + 18, y, { size: 15.5, color: C.ink, weight: '500' });
    y += 22;
  }
  y += 8;
  text(ctx, `Doors still locked: ${locked}    Keys held: ${state.keysHeld}`, px + 18, y, {
    size: 14, color: C.dim, weight: '600',
  });
  y += 34;

  // Compass dial.
  const cx = px + 52;
  const cy = y + 34;
  ctx.fillStyle = '#17102a';
  ctx.strokeStyle = state.hasCompass ? C.teal : C.panelEdge;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, 38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  text(ctx, 'N', cx, cy - 27, { size: 12, color: C.dim, align: 'center', weight: '800' });
  if (state.hasCompass) {
    const e = xyOf(state.maze, state.maze.exit);
    const ang = Math.atan2(e.y - state.player.py, e.x - state.player.px);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = C.exit;
    ctx.beginPath();
    ctx.moveTo(30, 0); ctx.lineTo(6, -8); ctx.lineTo(6, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, 'Compass points', px + 108, cy - 12, { size: 15, color: C.teal, weight: '700' });
    text(ctx, 'to the EXIT', px + 108, cy + 12, { size: 15, color: C.ink, weight: '500' });
  } else {
    text(ctx, '?', cx, cy + 2, { size: 30, color: C.faint, align: 'center', weight: '800' });
    text(ctx, 'A compass relic is', px + 108, cy - 12, { size: 15, color: C.dim, weight: '600' });
    text(ctx, 'hidden in the maze…', px + 108, cy + 12, { size: 15, color: C.dim, weight: '500' });
  }
  y = cy + 62;

  // Legend.
  text(ctx, 'LEGEND', px + 18, y, { size: 12, color: C.faint, weight: '800' });
  y += 26;
  const legend = [
    ['key', 'brass key — opens one door'],
    ['oil', 'oil flask — +35 oil, brighter light'],
    ['exit', 'glowing exit portal'],
    ['door', 'locked barred door'],
  ];
  for (const [kind, label] of legend) {
    const lx = px + 34;
    if (kind === 'key') drawKey(ctx, lx, y, 26);
    else if (kind === 'oil') drawOilFlask(ctx, lx, y, 26, 0);
    else if (kind === 'exit') {
      ctx.fillStyle = C.exit;
      ctx.beginPath(); ctx.arc(lx, y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0d5c33';
      ctx.beginPath(); ctx.arc(lx, y, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#4a2c14';
      ctx.fillRect(lx - 5, y - 13, 10, 26);
      ctx.strokeStyle = '#c7ccd9';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(lx - 5, y - 13, 10, 26);
      ctx.fillStyle = C.gold;
      ctx.beginPath(); ctx.arc(lx, y, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    text(ctx, label, px + 62, y, { size: 14.5, color: C.dim, weight: '500' });
    y += 30;
  }
  y += 4;
  text(ctx, 'Arrows / WASD move · click a cell to walk there', px + 18, y, { size: 13, color: C.faint, weight: '500' });
  y += 20;
  text(ctx, 'R restart · P pause · M mute', px + 18, y, { size: 13, color: C.faint, weight: '500' });
}

// ------------------------------------------------------------------ overlays
function button(ctx, state, id, label, x, y, w, h, primary = true) {
  ctx.fillStyle = primary ? '#c96a1e' : '#2c1f45';
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = primary ? C.gold : C.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 12); ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, {
    size: 19, color: primary ? '#fff6e0' : C.ink, align: 'center', weight: '800',
  });
  state.buttons.push({ id, x, y, w, h });
}

function overlayPanel(ctx, w, h) {
  const x = (VIEW.w - w) / 2;
  const y = (VIEW.h - h) / 2;
  ctx.fillStyle = 'rgba(10,6,20,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = 'rgba(30,19,48,0.97)';
  roundRect(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 2.5;
  roundRect(ctx, x, y, w, h, 20); ctx.stroke();
  return { x, y, w, h };
}

function drawStart(ctx, state) {
  const { x, y, w } = overlayPanel(ctx, 680, 560);
  const cx = x + w / 2;
  text(ctx, '🏮', cx, y + 62, { size: 46, align: 'center' });
  text(ctx, 'Lantern Labyrinth', cx, y + 122, {
    size: 52, color: C.gold, align: 'center', font: 'Georgia, serif', weight: '700',
  });
  text(ctx, 'Your lantern is dying. The exit is glowing. Mind the dark.', cx, y + 164, {
    size: 17, color: C.dim, align: 'center', weight: '500',
  });
  const how = [
    '🗝  Find brass keys to unlock barred doors on the route.',
    '🔥  Grab oil flasks — more oil, wider light. Dead ends cost oil.',
    '🧭  A hidden compass points straight to the exit.',
    '🗺  The minimap charts only where your light has been.',
    '⌨  Arrows / WASD to walk, or click a cell to pathfind there.',
    '⭐  Score rewards speed, few steps, and oil left in the tank.',
  ];
  let ly = y + 212;
  for (const line of how) {
    text(ctx, line, x + 64, ly, { size: 17.5, color: C.ink, weight: '500' });
    ly += 34;
  }
  button(ctx, state, 'start', '▶  Enter the Labyrinth  (Enter)', cx - 190, y + 448, 380, 56);
  text(ctx, 'Levels grow larger, with more locked doors and thirstier lanterns.', cx, y + 528, {
    size: 14, color: C.faint, align: 'center', weight: '500',
  });
}

function drawWin(ctx, state) {
  const s = state.winStats;
  const { x, y, w } = overlayPanel(ctx, 620, 520);
  const cx = x + w / 2;
  text(ctx, '✨ Level Clear! ✨', cx, y + 64, {
    size: 44, color: C.exit, align: 'center', font: 'Georgia, serif', weight: '700',
  });
  text(ctx, `You escaped Level ${s.level} with the lantern still burning.`, cx, y + 108, {
    size: 16.5, color: C.dim, align: 'center', weight: '500',
  });
  const rows = [
    ['Time', fmtTime(s.time)],
    ['Steps taken', String(s.steps)],
    ['Oil remaining', `${Math.ceil(s.oil)}%`],
    ['Maze charted', `${s.charted}%`],
    ['Level score', `+${s.score}`],
    ['Total score', String(s.total)],
  ];
  let ry = y + 158;
  for (const [label, value] of rows) {
    const hot = label.includes('score');
    text(ctx, label, x + 110, ry, { size: 19, color: hot ? C.gold : C.dim, weight: '600' });
    text(ctx, value, x + w - 110, ry, {
      size: 21, color: hot ? C.gold : C.ink, align: 'right', weight: '800',
    });
    ry += 40;
  }
  button(ctx, state, 'next', `Next Level ${s.level + 1}  ▶  (Enter)`, cx - 170, y + 412, 340, 56);
  text(ctx, 'Bigger maze, more doors, thirstier lantern…', cx, y + 490, {
    size: 14, color: C.faint, align: 'center', weight: '500',
  });
}

function drawLose(ctx, state) {
  const { x, y, w } = overlayPanel(ctx, 600, 420);
  const cx = x + w / 2;
  text(ctx, '🌑 The Lantern Died', cx, y + 72, {
    size: 42, color: C.red, align: 'center', font: 'Georgia, serif', weight: '700',
  });
  text(ctx, `Darkness took Level ${state.level} after ${fmtTime(state.time)} and ${state.steps} steps.`, cx, y + 122, {
    size: 16.5, color: C.dim, align: 'center', weight: '500',
  });
  const tips = [
    'Oil flasks hide in dead ends — detours can pay.',
    'Chart the minimap; re-walking known halls wastes oil.',
    'Click a charted cell and let your feet find the way.',
  ];
  let ty = y + 172;
  for (const tip of tips) {
    text(ctx, `•  ${tip}`, x + 80, ty, { size: 16.5, color: C.ink, weight: '500' });
    ty += 34;
  }
  button(ctx, state, 'retry', '↻  Relight & Retry  (Enter)', cx - 180, y + 292, 360, 56);
}

function drawPause(ctx, state) {
  const { x, y, w } = overlayPanel(ctx, 460, 300);
  const cx = x + w / 2;
  text(ctx, '⏸ Paused', cx, y + 76, {
    size: 40, color: C.gold, align: 'center', font: 'Georgia, serif', weight: '700',
  });
  text(ctx, 'The lantern waits, patient as stone.', cx, y + 122, {
    size: 16, color: C.dim, align: 'center', weight: '500',
  });
  button(ctx, state, 'resume', '▶  Resume  (P)', cx - 140, y + 168, 280, 54);
}

function drawToast(ctx, state) {
  if (!state.toast || state.now > state.toast.until) return;
  const msg = state.toast.text;
  ctx.font = '700 19px system-ui, sans-serif';
  const w = ctx.measureText(msg).width + 44;
  const x = VIEW.mazeX + (VIEW.mazeW - w) / 2;
  const y = VIEW.mazeY + 14;
  const fade = Math.min(1, (state.toast.until - state.now) / 0.4);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(24,15,38,0.92)';
  roundRect(ctx, x, y, w, 42, 21); ctx.fill();
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 1.8;
  roundRect(ctx, x, y, w, 42, 21); ctx.stroke();
  text(ctx, msg, x + w / 2, y + 22, { size: 19, color: C.ink, align: 'center', weight: '700' });
  ctx.restore();
}

// -------------------------------------------------------------------- master
export function draw(ctx, state) {
  state.buttons = [];
  // Backdrop with a soft radial warmth behind the maze.
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const bg = ctx.createRadialGradient(460, 420, 80, 460, 420, 720);
  bg.addColorStop(0, 'rgba(90,52,20,0.35)');
  bg.addColorStop(0.6, 'rgba(36,20,51,0.25)');
  bg.addColorStop(1, 'rgba(23,16,33,0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  const geo = mazeGeometry(state.maze);
  state.geo = geo;
  drawFloor(ctx, state, geo);
  drawExit(ctx, state, geo, false);
  drawItems(ctx, state, geo);
  drawDoors(ctx, state, geo);
  drawWalls(ctx, state, geo);
  drawPlayer(ctx, state, geo);
  drawDarkness(ctx, state, geo);
  if (state.screen !== 'start') drawExit(ctx, state, geo, true); // beacon through the dark

  // Low-oil warning: a breathing red vignette squeezes the maze edges, so
  // the danger registers even when the player is watching the minimap.
  if (state.screen === 'play' && state.oil < 25) {
    const pulse = 0.35 + 0.25 * Math.sin(state.now * 5);
    const vg = ctx.createRadialGradient(466, 427, 260, 466, 427, 640);
    vg.addColorStop(0, 'rgba(180,30,20,0)');
    vg.addColorStop(1, `rgba(180,30,20,${pulse})`);
    ctx.fillStyle = vg;
    ctx.fillRect(VIEW.mazeX - 12, VIEW.mazeY - 12, VIEW.mazeW + 24, VIEW.mazeH + 24);
  }

  drawHud(ctx, state);
  const { bottom } = drawMinimap(ctx, state);
  drawPanelText(ctx, state, bottom);
  drawToast(ctx, state);

  if (state.screen === 'start') drawStart(ctx, state);
  else if (state.screen === 'win') drawWin(ctx, state);
  else if (state.screen === 'lose') drawLose(ctx, state);
  else if (state.screen === 'pause') drawPause(ctx, state);

  if (state.muted) {
    text(ctx, '🔇 muted (M)', VIEW.w - 24, VIEW.h - 18, { size: 13, color: C.faint, align: 'right' });
  }
}

export { edgeKey };
