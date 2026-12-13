// Lantern Labyrinth — game state and rules.
//
// You are a lantern-bearer lost in a stone labyrinth. Each level is a fresh
// seeded maze: find brass keys, unlock the barred doors on the route, keep
// the lantern fed with oil flasks, chart the fog-of-war minimap, and reach
// the glowing exit before the light dies. Score rewards a fast, direct
// escape with oil to spare; levels grow larger and thirstier as you descend.

import { generateMaze, bfs, xyOf, edgeKey, DIR } from './maze-gen.js';
import { draw } from './render.js';
import { Input } from './input.js';
import { LanternAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new LanternAudio();

const STEP_TIME = 0.125; // seconds to walk one cell — brisk but smooth
const OIL_PER_STEP = 0.32;
const OIL_FLASK = 35;
const DEAD_END_OIL = 4;

const state = {
  screen: 'start',
  level: 1,
  seed: 0,
  maze: null,
  player: null,
  explored: new Set(),
  visited: new Set(),
  oil: 100,
  keysHeld: 0,
  hasCompass: false,
  time: 0,
  steps: 0,
  totalScore: 0,
  liveScore: 0,
  toast: null,
  buttons: [],
  geo: null,
  now: 0,
  muted: false,
  winStats: null,
  anim: null,
  pathQueue: [],
  bumpCooldown: 0,
  lowOilWarned: false,
  deadEndsHit: new Set(),
};

function toast(msg, seconds = 2.2) {
  state.toast = { text: msg, until: state.now + seconds };
}

function revealAround(cx, cy) {
  // Lantern light charts nearby cells on the minimap. Radius shrinks as the
  // oil runs low, so a dying lantern literally forgets how to see ahead.
  const radius = state.oil > 45 ? 2 : 1;
  const { maze } = state;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (Math.abs(x - cx) + Math.abs(y - cy) <= radius + 1) {
        state.explored.add(y * maze.cols + x);
      }
    }
  }
}

function setupLevel(level, seed, { revealAll = false } = {}) {
  state.level = level;
  state.seed = seed;
  state.maze = generateMaze(level, seed);
  state.player = {
    x: 0, y: 0, px: 0, py: 0,
    face: 'S', moving: false, bumpT: 0, bumpDir: { dx: 0, dy: 1 },
  };
  state.explored = new Set();
  state.visited = new Set([state.maze.start]);
  state.oil = 100;
  state.keysHeld = 0;
  state.hasCompass = false;
  state.time = 0;
  state.steps = 0;
  state.anim = null;
  state.pathQueue = [];
  state.lowOilWarned = false;
  state.deadEndsHit = new Set();
  if (revealAll) {
    for (let i = 0; i < state.maze.cols * state.maze.rows; i++) state.explored.add(i);
  } else {
    revealAround(0, 0);
  }
  updateScore();
}

function levelScore() {
  const raw = 1000 + state.level * 250
    - state.time * 3
    - state.steps * 4
    + state.oil * 6
    + (state.hasCompass ? 100 : 0);
  return Math.max(100, Math.round(raw));
}

function updateScore() {
  state.liveScore = state.totalScore + (state.screen === 'play' || state.screen === 'pause' ? levelScore() : 0);
}

function doorBetween(a, b) {
  const key = edgeKey(a, b);
  return state.maze.doors.find((d) => edgeKey(d.a, d.b) === key) || null;
}

function bump(dir) {
  const p = state.player;
  p.bumpT = 0.18;
  p.bumpDir = { dx: dir.dx, dy: dir.dy };
  p.face = dirName(dir);
  state.bumpCooldown = 0.24;
  audio.bump();
}

function dirName(dir) {
  if (dir === DIR.N) return 'N';
  if (dir === DIR.E) return 'E';
  if (dir === DIR.S) return 'S';
  return 'W';
}

// Attempt one cell-step in a direction. Returns true if the player moved.
function tryStep(dirLetter) {
  const dir = DIR[dirLetter];
  const p = state.player;
  const { maze } = state;
  const cur = p.y * maze.cols + p.x;
  p.face = dirLetter;
  if (maze.walls[cur] & dir.bit) {
    bump(dir);
    return false;
  }
  const nx = p.x + dir.dx;
  const ny = p.y + dir.dy;
  const target = ny * maze.cols + nx;
  const door = doorBetween(cur, target);
  if (door && door.locked) {
    if (state.keysHeld > 0) {
      state.keysHeld--;
      door.locked = false;
      audio.unlockDoor();
      toast('🗝 Door unlocked!');
    } else {
      audio.lockedRattle();
      toast('🔒 Locked! Find a brass key first.');
      bump(dir);
      return false;
    }
  }
  state.anim = { t: 0, fx: p.x, fy: p.y, tx: nx, ty: ny };
  p.moving = true;
  p.x = nx;
  p.y = ny;
  state.steps++;
  state.oil = Math.max(0, state.oil - OIL_PER_STEP);
  audio.step();
  return true;
}

function onArrive() {
  const p = state.player;
  const { maze } = state;
  const idx = p.y * maze.cols + p.x;
  const firstVisit = !state.visited.has(idx);
  state.visited.add(idx);
  revealAround(p.x, p.y);

  if (maze.keys.has(idx)) {
    maze.keys.delete(idx);
    state.keysHeld++;
    audio.pickupKey();
    toast('🗝 Brass key! It opens one barred door.');
  }
  if (maze.oils.has(idx)) {
    maze.oils.delete(idx);
    state.oil = Math.min(100, state.oil + OIL_FLASK);
    state.lowOilWarned = state.oil < 25;
    audio.pickupOil();
    toast(`🔥 Oil flask: +${OIL_FLASK} oil, light widens.`);
  }
  if (maze.compass === idx) {
    maze.compass = -1;
    state.hasCompass = true;
    audio.pickupCompass();
    toast('🧭 Compass found! It points to the EXIT.');
  }
  if (firstVisit && maze.deadEnds.has(idx) && idx !== maze.exit) {
    // A wrong turn: the lantern burns extra while you realise and turn back.
    state.oil = Math.max(0, state.oil - DEAD_END_OIL);
    state.deadEndsHit.add(idx);
    audio.deadEnd();
    toast(`Dead end — the detour burned ${DEAD_END_OIL} oil.`);
  }
  if (idx === maze.exit) winLevel();
}

function winLevel() {
  const score = levelScore();
  state.totalScore += score;
  state.winStats = {
    level: state.level,
    time: state.time,
    steps: state.steps,
    oil: state.oil,
    charted: Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100),
    score,
    total: state.totalScore,
  };
  state.screen = 'win';
  state.pathQueue = [];
  state.liveScore = state.totalScore;
  audio.win();
}

function loseLevel() {
  state.screen = 'lose';
  state.pathQueue = [];
  audio.lose();
}

function startGame() {
  state.totalScore = 0;
  setupLevel(1, (Math.random() * 0xffffffff) >>> 0);
  state.screen = 'play';
  toast('Find the glowing EXIT — keys first, mind the oil!', 3);
}

function nextLevel() {
  setupLevel(state.level + 1, (Math.random() * 0xffffffff) >>> 0);
  state.screen = 'play';
  toast(`Level ${state.level}: bigger maze, more doors…`, 2.6);
}

function retryLevel() {
  // Same seed, same maze: a fair second chance with what you learned.
  setupLevel(state.level, state.seed);
  state.screen = 'play';
  toast('Relit. Same labyrinth — use what you charted.', 2.6);
}

// Click-to-move: BFS over (cell, keysSpent) so a route through locked doors
// is only offered when the player actually holds enough keys for it.
function planPath(targetIdx) {
  const { maze } = state;
  const start = state.player.y * maze.cols + state.player.x;
  if (targetIdx === start) return [];
  const maxSpend = Math.min(state.keysHeld, maze.doors.filter((d) => d.locked).length);
  const keyOf = (idx, spent) => idx * 8 + spent;
  const prev = new Map([[keyOf(start, 0), null]]);
  const queue = [{ idx: start, spent: 0 }];
  let goal = null;
  for (let head = 0; head < queue.length && !goal; head++) {
    const { idx, spent } = queue[head];
    const { x, y } = xyOf(maze, idx);
    for (const dir of [DIR.N, DIR.E, DIR.S, DIR.W]) {
      if (maze.walls[idx] & dir.bit) continue;
      const n = (y + dir.dy) * maze.cols + (x + dir.dx);
      const door = doorBetween(idx, n);
      const nSpent = spent + (door && door.locked ? 1 : 0);
      if (nSpent > maxSpend) continue;
      const k = keyOf(n, nSpent);
      if (prev.has(k)) continue;
      prev.set(k, keyOf(idx, spent));
      if (n === targetIdx) { goal = k; break; }
      queue.push({ idx: n, spent: nSpent });
    }
  }
  if (goal === null) return null;
  const cells = [];
  let k = goal;
  while (k !== null) {
    cells.push(Math.floor(k / 8));
    k = prev.get(k);
  }
  cells.reverse();
  return cells.slice(1);
}

function handleClick(x, y) {
  audio.unlock();
  for (const b of state.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      audio.click();
      if (b.id === 'start') startGame();
      else if (b.id === 'next') nextLevel();
      else if (b.id === 'retry') retryLevel();
      else if (b.id === 'resume') state.screen = 'play';
      return;
    }
  }
  if (state.screen !== 'play' || !state.geo) return;
  const g = state.geo;
  const cx = Math.floor((x - g.ox) / g.cell);
  const cy = Math.floor((y - g.oy) / g.cell);
  if (cx < 0 || cy < 0 || cx >= state.maze.cols || cy >= state.maze.rows) return;
  const target = cy * state.maze.cols + cx;
  const path = planPath(target);
  if (path === null) {
    audio.lockedRattle();
    toast('No route there yet — a locked door bars the way.');
  } else if (path.length > 0) {
    state.pathQueue = path;
  }
}

function handleConfirm() {
  audio.unlock();
  if (state.screen === 'start') startGame();
  else if (state.screen === 'win') nextLevel();
  else if (state.screen === 'lose') retryLevel();
  else if (state.screen === 'pause') state.screen = 'play';
}

const input = new Input(canvas, {
  onDirection: () => {
    audio.unlock();
    state.pathQueue = []; // manual steering overrides click-to-move
  },
  onConfirm: handleConfirm,
  onRestart: () => {
    if (state.screen === 'play' || state.screen === 'pause' || state.screen === 'lose') retryLevel();
  },
  onMute: () => {
    state.muted = audio.toggleMute();
  },
  onPause: () => {
    if (state.screen === 'play') state.screen = 'pause';
    else if (state.screen === 'pause') state.screen = 'play';
  },
  onClick: handleClick,
});

function update(dt) {
  state.now += dt;
  const p = state.player;
  if (p.bumpT > 0) p.bumpT = Math.max(0, p.bumpT - dt);
  if (state.bumpCooldown > 0) state.bumpCooldown -= dt;
  if (state.screen !== 'play') return;

  state.time += dt;
  state.oil = Math.max(0, state.oil - state.maze.spec.oilDrainPerSec * dt);
  if (state.oil < 25 && !state.lowOilWarned) {
    state.lowOilWarned = true;
    audio.lowOil();
    toast('⚠ Oil low! The light is closing in…');
  }
  if (state.oil <= 0) {
    loseLevel();
    return;
  }

  if (state.anim) {
    const a = state.anim;
    a.t += dt / STEP_TIME;
    const k = Math.min(1, a.t);
    const ease = k * k * (3 - 2 * k); // smoothstep between cells
    p.px = a.fx + (a.tx - a.fx) * ease;
    p.py = a.fy + (a.ty - a.fy) * ease;
    if (k >= 1) {
      p.px = a.tx;
      p.py = a.ty;
      p.moving = false;
      state.anim = null;
      onArrive();
    }
  } else if (state.screen === 'play') {
    if (state.pathQueue.length > 0) {
      const next = state.pathQueue[0];
      const { x, y } = xyOf(state.maze, next);
      const dx = x - p.x;
      const dy = y - p.y;
      const letter = dx === 1 ? 'E' : dx === -1 ? 'W' : dy === 1 ? 'S' : 'N';
      if (tryStep(letter)) state.pathQueue.shift();
      else state.pathQueue = [];
    } else {
      const wanted = input.wantedDir();
      if (wanted && state.bumpCooldown <= 0) tryStep(wanted);
    }
  }
  updateScore();
}

// ------------------------------------------------------- deterministic scenes
// ?shot=start|play|win builds a fixed seeded scene for screenshots and
// previews: the title screen, a mid-game moment with a half-charted minimap
// and a live HUD, and the level-clear summary. Normal play ignores the param.
function shotScene(name) {
  const SEED = 20261212;
  if (name === 'play') {
    setupLevel(2, SEED);
    const { maze } = state;
    const path = maze.solution;
    const at = Math.floor(path.length * 0.45);
    // Chart everything within walking distance of the route so far, plus a
    // couple of side branches, so the minimap shows real fog-of-war edges.
    const { dist } = bfs(maze, maze.start);
    for (let i = 0; i < dist.length; i++) {
      if (dist[i] !== -1 && dist[i] <= at + 3) state.explored.add(i);
    }
    state.visited = new Set(path.slice(0, at + 1));
    const pos = xyOf(maze, path[at]);
    const nxt = xyOf(maze, path[Math.min(at + 1, path.length - 1)]);
    state.player.x = pos.x;
    state.player.y = pos.y;
    state.player.px = pos.x;
    state.player.py = pos.y;
    state.player.face = nxt.x > pos.x ? 'E' : nxt.x < pos.x ? 'W' : nxt.y > pos.y ? 'S' : 'N';
    // Mid-game inventory: one key in hand, compass found, oil partly spent.
    const firstKey = [...maze.keys][0];
    if (firstKey !== undefined) maze.keys.delete(firstKey);
    state.keysHeld = 1;
    maze.compass = -1;
    state.hasCompass = true;
    state.oil = 68;
    state.time = 83.4;
    state.steps = 47;
    state.screen = 'play';
    updateScore();
    toast('🧭 Compass found! It points to the EXIT.', 999);
  } else if (name === 'win') {
    setupLevel(2, SEED);
    const { maze } = state;
    for (const idx of maze.solution) {
      const { x, y } = xyOf(maze, idx);
      revealAround(x, y);
      state.visited.add(idx);
    }
    const e = xyOf(maze, maze.exit);
    state.player.x = e.x;
    state.player.y = e.y;
    state.player.px = e.x;
    state.player.py = e.y;
    state.oil = 57;
    state.time = 96.2;
    state.steps = 88;
    state.hasCompass = true;
    maze.compass = -1; // already collected on the way through
    for (const door of maze.doors) door.locked = false;
    state.totalScore = 1640;
    winLevel();
  } else {
    // Backdrop maze behind the start screen: charted near the entrance and
    // fading into fog, so the title sits over a labyrinth that reads as art
    // without claiming the whole map is known.
    setupLevel(1, SEED);
    const { dist } = bfs(state.maze, state.maze.start);
    for (let i = 0; i < dist.length; i++) {
      if (dist[i] !== -1 && dist[i] <= 9) state.explored.add(i);
    }
    state.visited = new Set(state.maze.solution.slice(0, 6));
    state.screen = 'start';
  }
}

shotScene(new URLSearchParams(location.search).get('shot'));

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  update(dt);
  draw(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
