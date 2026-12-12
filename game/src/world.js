// The run itself: one lantern-bearer, eight mazes, a clock and three hearts.
// The world owns the player, the pickups, the traps, the patrolling wisps and
// the fog-of-war memory, and advances them in fixed steps. It never draws and
// never listens to keys: main.js feeds it input, render.js paints its state.

import { buildLevel } from './maze.js';
import { createRandom } from './random.js';
import {
  COMPASS_SECONDS, EXPLORE_RADIUS, HOURGLASS_SECONDS, LIGHT, LIVES, MAZE_AREA,
  MAX_LEVEL, PLAYER, POINTS, TIMER, TIME_BONUS_PER_SECOND, WISP,
} from './config.js';

export const EVENT_NONE = 0;
export const EVENT_PICKUP = 1;
export const EVENT_KEY = 2;
export const EVENT_HURT = 4;
export const EVENT_CLEAR = 8;
export const EVENT_OVER = 16;
export const EVENT_WIN = 32;
export const EVENT_TIMEOUT = 64;

const ZERO = { x: 0, y: 0 };

/** The seed a level is built from, so a restarted level is the same maze. */
function levelSeed(baseSeed, level) {
  return ((baseSeed ^ Math.imul(level, 2654435761)) >>> 0) || 1;
}

function layoutFor(cols, rows) {
  const cs = Math.floor(Math.min(MAZE_AREA.width / cols, MAZE_AREA.height / rows));
  const w = cols * cs;
  const h = rows * cs;
  return { cs, ox: MAZE_AREA.x + (MAZE_AREA.width - w) / 2, oy: MAZE_AREA.y + (MAZE_AREA.height - h) / 2 };
}

export function createWorld(baseSeed) {
  const state = {
    baseSeed,
    level: 1,
    maze: null,
    cs: 32,
    ox: 0,
    oy: 0,
    player: {
      px: 0, py: 0, cell: [0, 0], lastCell: [0, 0], path: [],
      faceX: 1, faceY: 0, invuln: 0, walkPhase: 0, moving: false,
    },
    hearts: LIVES,
    score: 0,
    scoreAtLevelStart: 0,
    moves: 0,
    levelMoves: 0,
    embersGot: 0,
    hasKey: false,
    timeLeft: TIMER.start,
    levelTime: 0,
    totalTime: 0,
    elapsed: 0,
    compassUntil: -1,
    status: 'playing',
    lastClear: null,
    toasts: [],
    explored: new Uint8Array(0),
    particles: [],
    fx: createRandom((baseSeed ^ 0x9e3779b9) >>> 0),
    livesOverride: null,
  };

  function cellCentre(x, y) {
    return [state.ox + (x + 0.5) * state.cs, state.oy + (y + 0.5) * state.cs];
  }

  function cellAt(px, py) {
    const x = Math.floor((px - state.ox) / state.cs);
    const y = Math.floor((py - state.oy) / state.cs);
    return [
      Math.max(0, Math.min(state.maze.cols - 1, x)),
      Math.max(0, Math.min(state.maze.rows - 1, y)),
    ];
  }

  function markExplored(cx, cy) {
    const { cols, rows } = state.maze;
    const r = EXPLORE_RADIUS;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(rows - 1, Math.ceil(cy + r)); y += 1) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(cols - 1, Math.ceil(cx + r)); x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r * r) state.explored[y * cols + x] = 1;
      }
    }
  }

  function toast(text) {
    const now = state.elapsed;
    if (state.toasts.some((t) => t.text === text && t.until > now - 1.5)) return;
    state.toasts.push({ text, until: now + 3 });
    if (state.toasts.length > 3) state.toasts.shift();
  }

  function burst(x, y, colour, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = state.fx() * Math.PI * 2;
      const speed = 30 + state.fx() * 70;
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        life: 0.5 + state.fx() * 0.4,
        maxLife: 0.9,
        colour,
      });
    }
  }

  function beginLevel(level) {
    state.level = level;
    state.maze = buildLevel(level, levelSeed(baseSeed, level));
    const layout = layoutFor(state.maze.cols, state.maze.rows);
    state.cs = layout.cs;
    state.ox = layout.ox;
    state.oy = layout.oy;
    state.explored = new Uint8Array(state.maze.cols * state.maze.rows);
    state.particles = [];
    state.toasts = [];
    const [sx, sy] = cellCentre(0, 0);
    state.player.px = sx;
    state.player.py = sy;
    state.player.cell = [0, 0];
    state.player.lastCell = [0, 0];
    state.player.path = [];
    state.player.invuln = 0;
    state.player.faceX = 1;
    state.player.faceY = 0;
    state.embersGot = 0;
    state.hasKey = false;
    state.levelMoves = 0;
    state.levelTime = 0;
    state.timeLeft = TIMER.start + (level - 1) * TIMER.perLevel;
    state.compassUntil = -1;
    state.scoreAtLevelStart = state.score;
    state.status = 'playing';
    markExplored(0, 0);
  }

  function reset() {
    state.hearts = state.livesOverride ?? LIVES;
    state.score = 0;
    state.moves = 0;
    state.totalTime = 0;
    state.elapsed = 0;
    state.lastClear = null;
    beginLevel(1);
  }

  /** Restart this level after a timeout or an R: same maze, score wound back. */
  function restartLevel() {
    state.score = state.scoreAtLevelStart;
    state.moves -= state.levelMoves;
    beginLevel(state.level);
  }

  /** Push the player back to the cell they came from, briefly untouchable. */
  function hurtPlayer() {
    if (state.player.invuln > 0) return EVENT_NONE;
    state.hearts -= 1;
    state.player.invuln = PLAYER.invulnerable;
    state.player.path = [];
    const [lx, ly] = cellCentre(state.player.lastCell[0], state.player.lastCell[1]);
    state.player.px = lx;
    state.player.py = ly;
    state.player.cell = [...state.player.lastCell];
    if (state.hearts <= 0) {
      state.status = 'over';
      return EVENT_HURT | EVENT_OVER;
    }
    return EVENT_HURT;
  }

  function collectAtCell() {
    const maze = state.maze;
    const [cx, cy] = state.player.cell;
    let events = EVENT_NONE;
    const [px, py] = cellCentre(cx, cy);
    for (const ember of maze.embers) {
      if (!ember.taken && ember.x === cx && ember.y === cy) {
        ember.taken = true;
        state.embersGot += 1;
        state.score += POINTS.ember;
        burst(px, py, '#ff9a3d', 10);
        events |= EVENT_PICKUP;
      }
    }
    if (maze.key[0] === cx && maze.key[1] === cy && !state.hasKey) {
      state.hasKey = true;
      state.score += POINTS.key;
      burst(px, py, '#f2c94c', 16);
      toast('Brass key found — the golden gate is open.');
      events |= EVENT_KEY;
    }
    for (const glass of maze.hourglasses) {
      if (!glass.taken && glass.x === cx && glass.y === cy) {
        glass.taken = true;
        state.timeLeft += HOURGLASS_SECONDS;
        toast(`Hourglass — +${HOURGLASS_SECONDS} seconds.`);
        events |= EVENT_PICKUP;
      }
    }
    for (const compass of maze.compasses) {
      if (!compass.taken && compass.x === cx && compass.y === cy) {
        compass.taken = true;
        state.compassUntil = state.elapsed + COMPASS_SECONDS;
        toast('Compass — the gate is marked for a while.');
        events |= EVENT_PICKUP;
      }
    }
    return events;
  }

  function checkHazards() {
    const maze = state.maze;
    const [cx, cy] = state.player.cell;
    for (const spike of maze.spikes) {
      if (spike.armed && spike.x === cx && spike.y === cy) {
        spike.armed = false;
        spike.cooldown = 3;
        toast('Spikes! Watch where you step.');
        return hurtPlayer();
      }
    }
    const radius = state.cs * 0.62;
    for (const wisp of maze.wisps) {
      const [wx, wy] = wispPosition(wisp);
      const dx = state.player.px - wx;
      const dy = state.player.py - wy;
      if (dx * dx + dy * dy < radius * radius) {
        toast('A wisp brushed you — cold as winter.');
        return hurtPlayer();
      }
    }
    return EVENT_NONE;
  }

  function wispPosition(wisp) {
    const route = wisp.route;
    const a = route[Math.floor(wisp.pos)];
    const b = route[Math.min(route.length - 1, Math.floor(wisp.pos) + 1)];
    const t = wisp.pos - Math.floor(wisp.pos);
    const [ax, ay] = cellCentre(a[0], a[1]);
    const [bx, by] = cellCentre(b[0], b[1]);
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  }

  function stepWisps(dt) {
    const speed = WISP.speed + (state.level - 1) * WISP.perLevel;
    for (const wisp of state.maze.wisps) {
      wisp.pos += wisp.dir * speed * dt;
      const last = wisp.route.length - 1;
      if (wisp.pos >= last) {
        wisp.pos = last;
        wisp.dir = -1;
      } else if (wisp.pos <= 0) {
        wisp.pos = 0;
        wisp.dir = 1;
      }
    }
  }

  /**
   * Move the player circle by (dx, dy) pixels, sliding along any wall it
   * meets: walls sit on cell edges, so each axis is clamped against the
   * segments beside the player. A wall always pushes the player back to the
   * side they came from — never through it.
   */
  function movePlayer(dx, dy) {
    const r = PLAYER.radius * state.cs;
    const maze = state.maze;
    const tryMove = (mx, my) => {
      let nx = state.player.px + mx;
      let ny = state.player.py + my;
      const minCx = Math.max(0, Math.floor((nx - r - state.ox) / state.cs));
      const maxCx = Math.min(maze.cols - 1, Math.floor((nx + r - state.ox) / state.cs));
      const minCy = Math.max(0, Math.floor((ny - r - state.oy) / state.cs));
      const maxCy = Math.min(maze.rows - 1, Math.floor((ny + r - state.oy) / state.cs));
      for (let pass = 0; pass < 2; pass += 1) {
        for (let cy = minCy; cy <= maxCy; cy += 1) {
          for (let cx = minCx; cx <= maxCx; cx += 1) {
            const cell = maze.cells[cy][cx];
            const x0 = state.ox + cx * state.cs;
            const x1 = x0 + state.cs;
            const y0 = state.oy + cy * state.cs;
            const y1 = y0 + state.cs;
            if (cell.n && Math.abs(ny - y0) < r && nx + r > x0 && nx - r < x1) ny = ny < y0 ? y0 - r : y0 + r;
            if (cell.s && Math.abs(ny - y1) < r && nx + r > x0 && nx - r < x1) ny = ny < y1 ? y1 - r : y1 + r;
            if (cell.w && Math.abs(nx - x0) < r && ny + r > y0 && ny - r < y1) nx = nx < x0 ? x0 - r : x0 + r;
            if (cell.e && Math.abs(nx - x1) < r && ny + r > y0 && ny - r < y1) nx = nx < x1 ? x1 - r : x1 + r;
          }
        }
      }
      state.player.px = nx;
      state.player.py = ny;
    };
    tryMove(dx, 0);
    tryMove(0, dy);
  }

  function followPath(dt) {
    const path = state.player.path;
    if (path.length === 0) return false;
    const [tx, ty] = cellCentre(path[0][0], path[0][1]);
    const dx = tx - state.player.px;
    const dy = ty - state.player.py;
    const dist = Math.hypot(dx, dy);
    const speed = PLAYER.speed * state.cs;
    if (dist <= Math.max(2, speed * dt)) {
      state.player.px = tx;
      state.player.py = ty;
      path.shift();
      return true;
    }
    state.player.faceX = dx / dist;
    state.player.faceY = dy / dist;
    movePlayer((dx / dist) * speed * dt, (dy / dist) * speed * dt);
    return true;
  }

  function stepParticles(dt) {
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    // Torch sparks drift up now and then.
    if (state.fx() < dt * 2) {
      const torch = state.maze.torches[Math.floor(state.fx() * state.maze.torches.length)];
      if (torch) {
        const [tx, ty] = cellCentre(torch.x, torch.y);
        state.particles.push({
          x: tx + (state.fx() - 0.5) * 8, y: ty - 6,
          vx: (state.fx() - 0.5) * 10, vy: -18 - state.fx() * 14,
          life: 0.7, maxLife: 0.7, colour: '#ffb84d',
        });
      }
    }
  }

  function step(dt, input, attract = false) {
    state.elapsed += dt;
    if (state.player.invuln > 0) state.player.invuln -= dt;
    for (const spike of state.maze.spikes) {
      if (!spike.armed) {
        spike.cooldown -= dt;
        if (spike.cooldown <= 0) spike.armed = true;
      }
    }
    stepWisps(dt);
    stepParticles(dt);
    state.toasts = state.toasts.filter((t) => t.until > state.elapsed);
    if (attract || state.status !== 'playing') return EVENT_NONE;

    state.timeLeft -= dt;
    state.levelTime += dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      const events = EVENT_TIMEOUT;
      if (state.hearts - 1 <= 0) {
        state.hearts = 0;
        state.status = 'over';
        return events | EVENT_OVER;
      }
      state.hearts -= 1;
      toast('Out of time — a heart is lost, the maze resets.');
      restartLevel();
      return events | EVENT_HURT;
    }

    const player = state.player;
    const speed = PLAYER.speed * state.cs;
    let moved = false;
    if (player.path.length > 0) {
      moved = followPath(dt);
    } else if (input && (input.x !== 0 || input.y !== 0)) {
      const len = Math.hypot(input.x, input.y) || 1;
      player.faceX = input.x / len;
      player.faceY = input.y / len;
      movePlayer((input.x / len) * speed * dt, (input.y / len) * speed * dt);
      moved = true;
    }
    player.moving = moved;
    if (moved) player.walkPhase += dt * 9;

    const cell = cellAt(player.px, player.py);
    if (cell[0] !== player.cell[0] || cell[1] !== player.cell[1]) {
      player.lastCell = player.cell;
      player.cell = cell;
      state.moves += 1;
      state.levelMoves += 1;
      markExplored(cell[0], cell[1]);
    }

    let events = collectAtCell();
    events |= checkHazards();
    if (state.status !== 'playing') return events;

    // The gate: open only with the brass key in hand.
    const maze = state.maze;
    if (player.cell[0] === maze.exit[0] && player.cell[1] === maze.exit[1]) {
      if (!state.hasKey) {
        toast('The gate is locked — find the brass key first.');
      } else {
        const bonus = Math.ceil(state.timeLeft) * TIME_BONUS_PER_SECOND;
        state.score += bonus;
        state.totalTime += state.levelTime;
        state.lastClear = {
          level: state.level,
          timeUsed: state.levelTime,
          moves: state.levelMoves,
          embers: state.embersGot,
          embersTotal: maze.embers.length,
          bonus,
          score: state.score,
        };
        state.status = 'clear';
        burst(player.px, player.py, '#7dff9e', 24);
        return events | EVENT_CLEAR;
      }
    }
    return events;
  }

  /** The cheapest route from the player's cell to `cell`, spikes avoided. */
  function routeTo(cell) {
    const maze = state.maze;
    const from = state.player.cell;
    if (from[0] === cell[0] && from[1] === cell[1]) return [];
    const spikeAt = new Set(maze.spikes.map((s) => `${s.x},${s.y}`));
    // Dijkstra: a spike cell costs 100 steps, so the route goes around one.
    const dist = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(Infinity));
    const prev = Array.from({ length: maze.rows }, () => new Array(maze.cols).fill(null));
    dist[from[1]][from[0]] = 0;
    const open = [[0, from[0], from[1]]];
    while (open.length > 0) {
      let best = 0;
      for (let i = 1; i < open.length; i += 1) if (open[i][0] < open[best][0]) best = i;
      const [d, cx, cy] = open.splice(best, 1)[0];
      if (d > dist[cy][cx]) continue;
      if (cx === cell[0] && cy === cell[1]) break;
      for (const [nx, ny] of routeBetweenNeighbours(cx, cy)) {
        const cost = d + (spikeAt.has(`${nx},${ny}`) ? 100 : 1);
        if (cost < dist[ny][nx]) {
          dist[ny][nx] = cost;
          prev[ny][nx] = [cx, cy];
          open.push([cost, nx, ny]);
        }
      }
    }
    if (dist[cell[1]][cell[0]] === Infinity) return null;
    const route = [];
    let at = cell;
    while (!(at[0] === from[0] && at[1] === from[1])) {
      route.push(at);
      at = prev[at[1]][at[0]];
    }
    route.reverse();
    return route;
  }

  function routeBetweenNeighbours(x, y) {
    const maze = state.maze;
    const out = [];
    const cells = maze.cells;
    if (!cells[y][x].n && y > 0) out.push([x, y - 1]);
    if (!cells[y][x].s && y < maze.rows - 1) out.push([x, y + 1]);
    if (!cells[y][x].w && x > 0) out.push([x - 1, y]);
    if (!cells[y][x].e && x < maze.cols - 1) out.push([x + 1, y]);
    return out;
  }

  /** Any wisp close enough to the player to be a threat, in cells. */
  function wispThreat(radiusCells) {
    const radius = radiusCells * state.cs;
    for (const wisp of state.maze.wisps) {
      const [wx, wy] = wispPosition(wisp);
      const dx = state.player.px - wx;
      const dy = state.player.py - wy;
      if (dx * dx + dy * dy < radius * radius) return true;
    }
    return false;
  }

  function exploredCount() {
    let count = 0;
    for (let i = 0; i < state.explored.length; i += 1) count += state.explored[i];
    return count;
  }

  /** A route starts from wherever the player stands. When they are off
   * their cell's centre, lead with the centre itself: every leg then starts
   * centred and runs straight through an open edge, so the route can never
   * clip a corner wall. */
  function setPath(cells) {
    const player = state.player;
    const [ccx, ccy] = cellCentre(player.cell[0], player.cell[1]);
    if (cells.length > 0 && Math.hypot(ccx - player.px, ccy - player.py) > 3) {
      state.player.path = [[player.cell[0], player.cell[1]], ...cells];
    } else {
      state.player.path = cells.slice();
    }
  }

  // A maze is built at once, so the title screen has one to show behind it.
  beginLevel(1);

  return {
    state,
    reset,
    beginLevel,
    step,
    cellCentre,
    cellAt,
    wispPosition,
    wispThreat,
    routeTo,
    exploredCount,
    setLives(n) {
      state.livesOverride = n;
    },
    walkToCell(cell) {
      const route = routeTo(cell);
      if (route) setPath(route);
      return route !== null;
    },
    hasPath() {
      return state.player.path.length > 0;
    },
    setPath,
    clearPath() {
      state.player.path = [];
    },
    restartLevel,
    nextLevel() {
      if (state.level >= MAX_LEVEL) {
        state.status = 'win';
        return EVENT_WIN;
      }
      beginLevel(state.level + 1);
      return EVENT_NONE;
    },
    lightRadius() {
      // The lantern breathes a little.
      return LIGHT.player * (1 + LIGHT.flicker * Math.sin(state.elapsed * 2.3) + LIGHT.flicker * 0.5 * Math.sin(state.elapsed * 5.7));
    },
  };
}
