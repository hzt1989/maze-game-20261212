// The screenshot scenes behind ?shot=start|play|map|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by an autopilot that walks breadth-first routes (around spikes, pausing
// for wisps), so the frame is what a short game really looks like and the
// same seed always gives the same frame.

import { STEP } from './config.js';
import { neighbours } from './maze.js';
import { SCREEN_CLEAR, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const ZERO = { x: 0, y: 0 };

/** A wisp close enough to the player that the autopilot gets out of its way. */
function wispThreat(world) {
  return world.wispThreat(1.6);
}

/**
 * Step aside from a wisp: one committed step to the neighbouring cell
 * farthest from the nearest wisp, off every wisp's patrol route and off the
 * spikes. Standing still lets the patrol walk straight into the player, and
 * re-picking the step every tick makes the player zigzag, so a dodge is
 * picked once and walked to the end.
 */
function dodgeWisp(world) {
  const state = world.state;
  const maze = state.maze;
  const [cx, cy] = state.player.cell;
  const spikes = new Set(maze.spikes.map((s) => `${s.x},${s.y}`));
  const patrol = new Set();
  for (const wisp of maze.wisps) {
    for (const [wx, wy] of wisp.route) patrol.add(`${wx},${wy}`);
  }
  let best = null;
  let bestScore = -Infinity;
  for (const [nx, ny] of neighbours(maze.cells, maze.cols, maze.rows, cx, cy)) {
    const [px, py] = world.cellCentre(nx, ny);
    let nearest = Infinity;
    for (const wisp of maze.wisps) {
      const [wx, wy] = world.wispPosition(wisp);
      nearest = Math.min(nearest, Math.hypot(wx - px, wy - py));
    }
    let score = nearest;
    if (patrol.has(`${nx},${ny}`)) score -= 500;
    if (spikes.has(`${nx},${ny}`)) score -= 1000;
    if (score > bestScore) {
      bestScore = score;
      best = [nx, ny];
    }
  }
  if (best) world.setPath([best]);
}

/**
 * Walk to `dest` (a fraction of the route, when only part of the way is
 * wanted). Returns true when the player arrives, false when the run ends
 * first or the guard gives up.
 */
function walkTo(world, dest, fraction = 1) {
  const full = world.routeTo(dest);
  if (!full) return false;
  const route = fraction < 1 ? full.slice(0, Math.max(1, Math.floor(full.length * fraction))) : full;
  if (route.length === 0) return true;
  const target = route[route.length - 1];
  world.setPath(route);
  let guard = 0;
  let dodging = false;
  while (guard < 60 * 400) {
    guard += 1;
    if (world.state.status !== 'playing') return world.state.status === 'clear';
    if (wispThreat(world)) {
      if (!dodging) {
        dodgeWisp(world);
        dodging = true;
      }
      world.step(STEP, ZERO);
      if (!world.hasPath()) dodging = false;
      continue;
    }
    dodging = false;
    if (!world.hasPath()) {
      const retry = world.routeTo(target);
      if (!retry || retry.length === 0) return true;
      world.setPath(retry);
      continue;
    }
    world.step(STEP, ZERO);
  }
  return false;
}

/**
 * A depth-first walk that visits every cell, backtracking included, so each
 * step moves to an adjacent cell: the order the map shot explores in.
 */
function tourWalk(maze) {
  const { cols, rows, cells } = maze;
  const walk = [[0, 0]];
  const seen = new Set(['0,0']);
  const stack = [[0, 0]];
  const moves = [
    [0, -1, 'n'], [1, 0, 'e'], [0, 1, 's'], [-1, 0, 'w'],
  ];
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    let next = null;
    for (const [dx, dy, wall] of moves) {
      if (cells[cy][cx][wall]) continue;
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (seen.has(`${nx},${ny}`)) continue;
      next = [nx, ny];
      break;
    }
    if (!next) {
      stack.pop();
      if (stack.length > 0) walk.push(stack[stack.length - 1]);
      continue;
    }
    seen.add(`${next[0]},${next[1]}`);
    walk.push(next);
    stack.push(next);
  }
  return walk;
}

/**
 * Follow the tour until most of the map is known, skipping spike cells as
 * stops (the route still crosses them only when there is no other way).
 * Returns true when the map is well explored.
 */
function exploreTour(world) {
  const maze = world.state.maze;
  const spikes = new Set(maze.spikes.map((s) => `${s.x},${s.y}`));
  const walk = tourWalk(maze);
  const total = maze.cols * maze.rows;
  let index = 1;
  let guard = 0;
  let dodging = false;
  while (guard < 60 * 900) {
    guard += 1;
    if (world.state.status !== 'playing') return false;
    if (world.exploredCount() / total >= 0.8) return true;
    const cell = world.state.player.cell;
    while (index < walk.length && walk[index][0] === cell[0] && walk[index][1] === cell[1]) index += 1;
    while (index < walk.length && spikes.has(`${walk[index][0]},${walk[index][1]}`)) index += 1;
    if (index >= walk.length) return true;
    if (wispThreat(world)) {
      if (!dodging) {
        dodgeWisp(world);
        dodging = true;
      }
      world.step(STEP, ZERO);
      if (!world.hasPath()) dodging = false;
      continue;
    }
    dodging = false;
    if (!world.hasPath()) {
      const route = world.routeTo(walk[index]);
      if (!route) return false;
      if (route.length === 0) {
        index += 1;
        continue;
      }
      world.setPath(route);
      continue;
    }
    world.step(STEP, ZERO);
  }
  return false;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best score to show. Any other name is the title scene.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    world.reset();
    world.beginLevel(3);
    // Mid-hunt, not yet at the key: part of the way there, the lantern lit,
    // the map only partly filled — the hunt still ahead of the player.
    walkTo(world, world.state.maze.key, 0.4);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'map') {
    world.reset();
    world.beginLevel(5);
    exploreTour(world);
    // Make sure the gate itself is on the map.
    const exit = world.state.maze.exit;
    if (world.state.explored[exit[1] * world.state.maze.cols + exit[0]] !== 1) {
      walkTo(world, exit);
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'end') {
    world.reset();
    world.beginLevel(1);
    walkTo(world, world.state.maze.key);
    walkTo(world, world.state.maze.exit);
    return { screen: world.state.status === 'clear' ? SCREEN_CLEAR : SCREEN_PLAY, best: world.state.score };
  }
  world.reset();
  world.beginLevel(1);
  for (let i = 0; i < 120; i += 1) world.step(STEP, ZERO, true);
  return { screen: SCREEN_TITLE, best: 0 };
}
