// The maze itself: a grid of cells joined by open walls, built with a
// recursive backtracker and then lightly braided so loops exist, plus the
// breadth-first search the game, the minimap and the autopilot all share.
//
// A cell is `{ n, e, s, w }`, one boolean per wall. The start is the top-left
// cell; the gate sits at the far end of the maze, the brass key far from both,
// embers hide in dead ends, and spikes, torches and wisps are placed off the
// paths the player has to take.

import { LEVELS, PLACEMENT } from './config.js';
import { createRandom, randomInt, randomPick, shuffled } from './random.js';

/** The four compass steps, each with the wall it crosses on either side. */
const STEPS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

function cellKey(x, y) {
  return `${x},${y}`;
}

/** Carve a perfect maze (every cell reachable, exactly one route between any two). */
function carve(cols, rows, rng) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    const row = [];
    for (let x = 0; x < cols; x += 1) row.push({ n: true, e: true, s: true, w: true, seen: false });
    cells.push(row);
  }
  const stack = [[0, 0]];
  cells[0][0].seen = true;
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const open = [];
    for (const step of STEPS) {
      const nx = cx + step.dx;
      const ny = cy + step.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || cells[ny][nx].seen) continue;
      open.push(step);
    }
    if (open.length === 0) {
      stack.pop();
      continue;
    }
    const step = randomPick(rng, open);
    const nx = cx + step.dx;
    const ny = cy + step.dy;
    cells[cy][cx][step.wall] = false;
    cells[ny][nx][step.opposite] = false;
    cells[ny][nx].seen = true;
    stack.push([nx, ny]);
  }
  for (const row of cells) for (const cell of row) delete cell.seen;
  return cells;
}

/**
 * Knock a few extra walls out of dead ends, so the maze has loops: a wrong
 * turn can be undone without walking all the way back, and a wisp's patrol
 * has more than one way around.
 */
function braid(cells, cols, rows, rng) {
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const cell = cells[y][x];
      const walls = STEPS.filter((step) => cell[step.wall]).length;
      if (walls !== 3 || rng() > 0.16) continue;
      const candidates = STEPS.filter((step) => {
        const nx = x + step.dx;
        const ny = y + step.dy;
        return nx >= 0 && ny >= 0 && nx < cols && ny < rows && cell[step.wall];
      });
      if (candidates.length === 0) continue;
      const step = randomPick(rng, candidates);
      cell[step.wall] = false;
      cells[y + step.dy][x + step.dx][step.opposite] = false;
    }
  }
}

/** Cells you can walk to from (sx, sy), without crossing a wall. */
export function neighbours(cells, cols, rows, x, y) {
  const out = [];
  for (const step of STEPS) {
    if (cells[y][x][step.wall]) continue;
    const nx = x + step.dx;
    const ny = y + step.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    out.push([nx, ny]);
  }
  return out;
}

/**
 * Breadth-first distances from (sx, sy) and, for every cell, the cell the
 * search came from — enough to rebuild any route.
 */
export function bfs(cells, cols, rows, sx, sy) {
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const prev = Array.from({ length: rows }, () => new Array(cols).fill(null));
  dist[sy][sx] = 0;
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head += 1) {
    const [cx, cy] = queue[head];
    for (const [nx, ny] of neighbours(cells, cols, rows, cx, cy)) {
      if (dist[ny][nx] !== -1) continue;
      dist[ny][nx] = dist[cy][cx] + 1;
      prev[ny][nx] = [cx, cy];
      queue.push([nx, ny]);
    }
  }
  return { dist, prev };
}

/** The cells of the shortest route from `from` to `to`, not counting `from`. */
export function routeBetween(cells, cols, rows, from, to) {
  const { dist, prev } = bfs(cells, cols, rows, from[0], from[1]);
  if (dist[to[1]][to[0]] === -1) return null;
  const route = [];
  let at = to;
  while (!(at[0] === from[0] && at[1] === from[1])) {
    route.push(at);
    at = prev[at[1]][at[0]];
  }
  route.reverse();
  return route;
}

/** Cells with three walls: the dead ends, where embers hide. */
function deadEnds(cells, cols, rows) {
  const out = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      const walls = STEPS.filter((step) => cells[y][x][step.wall]).length;
      if (walls === 3) out.push([x, y]);
    }
  }
  return out;
}

/**
 * Build one level: the maze, the gate, the key, the pickups, the traps, the
 * torches and the wisp patrol routes. Deterministic for a given level and seed.
 */
export function buildLevel(level, seed) {
  const rng = createRandom(seed);
  const { cols, rows } = LEVELS[level - 1];
  const cells = carve(cols, rows, rng);
  braid(cells, cols, rows, rng);

  const start = [0, 0];
  const fromStart = bfs(cells, cols, rows, 0, 0);
  let farthest = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) farthest = Math.max(farthest, fromStart.dist[y][x]);
  }

  // The gate: one of the farthest cells from the start.
  const gatePool = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (fromStart.dist[y][x] >= farthest - 1) gatePool.push([x, y]);
    }
  }
  const exit = randomPick(rng, gatePool);
  const fromExit = bfs(cells, cols, rows, exit[0], exit[1]);

  const taken = new Set([cellKey(0, 0), cellKey(exit[0], exit[1])]);
  const free = (x, y) => !taken.has(cellKey(x, y));

  // The brass key: far from the start and a good walk from the gate.
  const keyPool = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (free(x, y) && fromStart.dist[y][x] >= Math.floor(farthest * 0.6) && fromExit.dist[y][x] >= 5) keyPool.push([x, y]);
    }
  }
  const key = keyPool.length > 0
    ? keyPool.reduce((best, cell) => (fromStart.dist[cell[1]][cell[0]] > fromStart.dist[best[1]][best[0]] ? cell : best), keyPool[0])
    : [cols - 1, rows - 1];
  taken.add(cellKey(key[0], key[1]));

  // Embers: dead ends first, so exploring pays.
  const emberCount = Math.min(PLACEMENT.embersBase + (level - 1) * PLACEMENT.embersPerLevel, PLACEMENT.embersMax);
  const embers = [];
  for (const [x, y] of shuffled(rng, deadEnds(cells, cols, rows))) {
    if (embers.length >= emberCount) break;
    if (!free(x, y)) continue;
    embers.push({ x, y, taken: false });
    taken.add(cellKey(x, y));
  }

  /** A random open cell at least `minDist` from the start and not yet used. */
  function spareCell(minDist, avoid = null) {
    const pool = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        if (free(x, y) && fromStart.dist[y][x] >= minDist && !(avoid && avoid.has(cellKey(x, y)))) pool.push([x, y]);
      }
    }
    if (pool.length === 0) return null;
    const cell = randomPick(rng, pool);
    taken.add(cellKey(cell[0], cell[1]));
    return { x: cell[0], y: cell[1] };
  }

  const hourglassCount = level >= PLACEMENT.hourglassesFromLevel ? 2 : PLACEMENT.hourglasses;
  const hourglasses = [];
  for (let i = 0; i < hourglassCount; i += 1) {
    const cell = spareCell(6);
    if (cell) hourglasses.push({ ...cell, taken: false });
  }

  const compasses = [];
  if (level >= PLACEMENT.compassesFromLevel) {
    const cell = spareCell(6);
    if (cell) compasses.push({ ...cell, taken: false });
  }

  // Spikes: off the start, never on a pickup, never on the shortest route
  // from the start to the key or from the key to the gate — the way through
  // is always spike-free, and the traps punish wandering, not progress.
  const spikeCount = Math.min(PLACEMENT.spikesBase + (level - 1) * PLACEMENT.spikesPerLevel, PLACEMENT.spikesMax);
  const spikes = [];
  const mainRoute = new Set();
  const toKey = routeBetween(cells, cols, rows, start, key);
  const toGate = routeBetween(cells, cols, rows, key, exit);
  for (const cell of [...(toKey ?? []), ...(toGate ?? [])]) mainRoute.add(cellKey(cell[0], cell[1]));
  for (let i = 0; i < spikeCount; i += 1) {
    const cell = spareCell(3, mainRoute);
    if (cell) spikes.push({ ...cell, armed: true, cooldown: 0 });
  }

  // Torches: spread out, so the dark has pockets of light.
  const torchCount = PLACEMENT.torchesBase + (level - 1) * PLACEMENT.torchesPerLevel;
  const torches = [];
  const torchCells = shuffled(rng, (() => {
    const all = [];
    for (let y = 0; y < rows; y += 1) for (let x = 0; x < cols; x += 1) all.push([x, y]);
    return all;
  })());
  for (const [x, y] of torchCells) {
    if (torches.length >= torchCount) break;
    if (torches.some((t) => Math.abs(t.x - x) + Math.abs(t.y - y) < 4)) continue;
    torches.push({ x, y, phase: rng() * Math.PI * 2 });
  }

  // Wisps: each patrols the shortest route between two far-apart cells.
  const wispCount = Math.min(Math.floor(level / 2) + PLACEMENT.wispsPerTwoLevels, PLACEMENT.wispsMax);
  const wisps = [];
  for (let i = 0; i < wispCount; i += 1) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const a = [randomInt(rng, cols), randomInt(rng, rows)];
      const b = [randomInt(rng, cols), randomInt(rng, rows)];
      const route = routeBetween(cells, cols, rows, a, b);
      if (route && route.length >= 8) {
        wisps.push({ route: [a, ...route], pos: 0, dir: 1 });
        break;
      }
    }
  }

  return {
    level, cols, rows, cells, start, exit, key,
    embers, hourglasses, compasses, spikes, torches, wisps,
    farthest,
  };
}
