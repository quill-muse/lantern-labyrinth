// Lantern Labyrinth — maze generation.
//
// A maze is a rectangular grid of cells. Each cell stores a wall bitmask
// (N=1, E=2, S=4, W=8). Generation is a seeded recursive-backtracker carve,
// followed by a light "braiding" pass that knocks down a few extra walls so
// the labyrinth has loops and route choices instead of one forced corridor.
// On top of the carved grid we place the gameplay furniture: a glowing exit
// at the far end of the longest route, locked doors straddling the solution
// path, keys hidden in side branches the player can reach before each door,
// lantern-oil flasks in dead ends, and one compass relic.

export const DIR = {
  N: { dx: 0, dy: -1, bit: 1, opp: 4 },
  E: { dx: 1, dy: 0, bit: 2, opp: 8 },
  S: { dx: 0, dy: 1, bit: 4, opp: 1 },
  W: { dx: -1, dy: 0, bit: 8, opp: 2 },
};
export const DIRS = [DIR.N, DIR.E, DIR.S, DIR.W];

// Small deterministic PRNG (mulberry32) so a seed always builds the same maze.
// Screenshot scenes and level retries rely on that reproducibility.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function levelSpec(level) {
  // Levels grow in size, door count and oil pressure. Sizes are capped so
  // cells stay readable on a 1280x800 canvas.
  return {
    cols: Math.min(11 + (level - 1) * 2, 21),
    rows: Math.min(8 + (level - 1) * 2, 16),
    doors: Math.min(1 + Math.floor((level - 1) / 1), 3),
    oilFlasks: 3 + Math.min(level, 4),
    oilDrainPerSec: 0.55 + level * 0.12,
    braid: 0.10 + Math.min(level * 0.01, 0.06),
  };
}

export function idxOf(maze, x, y) {
  return y * maze.cols + x;
}
export function xyOf(maze, idx) {
  return { x: idx % maze.cols, y: Math.floor(idx / maze.cols) };
}

// Edge identity for a doorway between two neighbouring cells, order-free.
export function edgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function carve(cols, rows, rng) {
  const walls = new Array(cols * rows).fill(15);
  const seen = new Array(cols * rows).fill(false);
  const stack = [0];
  seen[0] = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const options = [];
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const n = ny * cols + nx;
      if (!seen[n]) options.push({ d, n });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { d, n } = options[Math.floor(rng() * options.length)];
    walls[cur] &= ~d.bit;
    walls[n] &= ~d.opp;
    seen[n] = true;
    stack.push(n);
  }
  return walls;
}

function braid(walls, cols, rows, rng, amount) {
  // Knock down some interior walls to create loops. Loops matter for the
  // game: they give wrong turns somewhere to go and let a careful player
  // route around a dead end instead of backtracking the whole way.
  const candidates = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (x + 1 < cols && (walls[i] & DIR.E.bit)) candidates.push([i, i + 1, DIR.E]);
      if (y + 1 < rows && (walls[i] & DIR.S.bit)) candidates.push([i, i + cols, DIR.S]);
    }
  }
  // Fisher-Yates with the seeded rng.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const knock = Math.floor(candidates.length * amount);
  for (let k = 0; k < knock; k++) {
    const [a, b, d] = candidates[k];
    walls[a] &= ~d.bit;
    walls[b] &= ~d.opp;
  }
}

// Breadth-first distances / parents over open passages. `blockedEdges` is a
// Set of edgeKey strings treated as impassable (locked doors, for key
// placement and for click-to-move pathfinding).
export function bfs(maze, fromIdx, blockedEdges = null) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const parent = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [fromIdx];
  dist[fromIdx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const { x, y } = xyOf(maze, cur);
    for (const d of DIRS) {
      if (maze.walls[cur] & d.bit) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
      const n = ny * maze.cols + nx;
      if (dist[n] !== -1) continue;
      if (blockedEdges && blockedEdges.has(edgeKey(cur, n))) continue;
      dist[n] = dist[cur] + 1;
      parent[n] = cur;
      queue.push(n);
    }
  }
  return { dist, parent };
}

export function pathTo(parent, target) {
  const path = [];
  let cur = target;
  while (cur !== -1) {
    path.push(cur);
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function shuffled(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function generateMaze(level, seed) {
  const spec = levelSpec(level);
  const { cols, rows } = spec;
  const rng = makeRng(seed);
  const walls = carve(cols, rows, rng);
  braid(walls, cols, rows, rng, spec.braid);

  const maze = {
    level, seed, cols, rows, walls, spec,
    start: 0,
    exit: 0,
    solution: [],
    doors: [],        // {a, b, locked}
    keys: new Set(),  // cell indices holding a brass key
    oils: new Set(),  // cell indices holding an oil flask
    compass: -1,      // cell index of the compass relic, or -1
    deadEnds: new Set(),
  };

  // Start in the top-left corner; the exit is the cell furthest from it by
  // walking distance, which makes the solution route properly long.
  const { dist, parent } = bfs(maze, maze.start);
  let far = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] > dist[far]) far = i;
  maze.exit = far;
  maze.solution = pathTo(parent, far);
  const onSolution = new Set(maze.solution);

  for (let i = 0; i < walls.length; i++) {
    const open = DIRS.filter((d) => !(walls[i] & d.bit)).length;
    if (open === 1 && i !== maze.start && i !== maze.exit) maze.deadEnds.add(i);
  }

  placeDoorsAndKeys(maze, rng, onSolution);
  placePickups(maze, rng, onSolution);
  return maze;
}

function placeDoorsAndKeys(maze, rng, onSolution) {
  // Doors sit ON the solution path, spaced along it, so the player cannot
  // simply walk around them (loops may offer a detour on later levels, which
  // is a reward for exploring). Each key is placed in a cell reachable from
  // the start without crossing ANY locked door, preferring side branches and
  // dead ends — the player must detour, but can never be soft-locked.
  const path = maze.solution;
  const doorCount = Math.min(maze.spec.doors, Math.max(1, Math.floor(path.length / 9)));
  const usedAt = new Set();
  for (let k = 0; k < doorCount; k++) {
    const frac = (k + 1) / (doorCount + 1);
    let at = Math.floor(path.length * frac);
    at = Math.max(3, Math.min(path.length - 3, at));
    while (usedAt.has(at) && at < path.length - 3) at++;
    usedAt.add(at);
    maze.doors.push({ a: path[at], b: path[at + 1], locked: true });
  }
  const blocked = new Set(maze.doors.map((d) => edgeKey(d.a, d.b)));
  const { dist } = bfs(maze, maze.start, blocked);
  const reachable = [];
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] >= 3 && i !== maze.exit) reachable.push(i);
  }
  const branchCells = shuffled(reachable.filter((i) => !onSolution.has(i)), rng);
  const deadFirst = branchCells.sort(
    (a, b) => (maze.deadEnds.has(b) ? 1 : 0) - (maze.deadEnds.has(a) ? 1 : 0),
  );
  const fallback = shuffled(reachable, rng);
  const pool = [...deadFirst, ...fallback];
  for (const cell of pool) {
    if (maze.keys.size >= maze.doors.length) break;
    if (!maze.keys.has(cell)) maze.keys.add(cell);
  }
}

function placePickups(maze, rng, onSolution) {
  // Oil flasks reward exploring dead ends and far branches; the compass sits
  // somewhere off the direct route so finding it feels earned.
  const taken = new Set([maze.start, maze.exit, ...maze.keys]);
  const dead = shuffled([...maze.deadEnds].filter((i) => !taken.has(i)), rng);
  const branch = shuffled(
    Array.from({ length: maze.cols * maze.rows }, (_, i) => i)
      .filter((i) => !taken.has(i) && !onSolution.has(i)),
    rng,
  );
  const anywhere = shuffled(
    Array.from({ length: maze.cols * maze.rows }, (_, i) => i).filter((i) => !taken.has(i)),
    rng,
  );
  const pool = [...dead, ...branch, ...anywhere];
  for (const cell of pool) {
    if (maze.oils.size >= maze.spec.oilFlasks) break;
    if (!maze.oils.has(cell)) maze.oils.add(cell);
  }
  for (const cell of [...branch, ...anywhere]) {
    if (!maze.oils.has(cell) && !maze.keys.has(cell)) {
      maze.compass = cell;
      break;
    }
  }
}
