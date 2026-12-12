// The minimap in the side panel: it fills in as the lantern-bearer explores.
// Unexplored cells stay black, explored ones show their walls, and the gate,
// the key, the embers and the player appear once their cells are known.

import { PALETTE } from './config.js';

/**
 * Draw the maze's explored memory into `rect` (logical coordinates), and
 * return the explored share, 0 to 1.
 */
export function drawMinimap(ctx, state, rect) {
  const maze = state.maze;
  const { cols, rows } = maze;
  const cell = Math.min(rect.width / cols, rect.height / rows);
  const w = cols * cell;
  const h = rows * cell;
  const ox = rect.x + (rect.width - w) / 2;
  const oy = rect.y + (rect.height - h) / 2;

  ctx.save();
  ctx.fillStyle = '#04060c';
  ctx.fillRect(ox, oy, w, h);

  const exploredAt = (x, y) => state.explored[y * cols + x] === 1;
  let explored = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!exploredAt(x, y)) continue;
      explored += 1;
      ctx.fillStyle = '#22304f';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Walls of explored cells, drawn as pale lines.
  ctx.strokeStyle = '#5d74ad';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!exploredAt(x, y)) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const walls = maze.cells[y][x];
      if (walls.n) {
        ctx.moveTo(px, py);
        ctx.lineTo(px + cell, py);
      }
      if (walls.w) {
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + cell);
      }
      if (y === rows - 1 && walls.s) {
        ctx.moveTo(px, py + cell);
        ctx.lineTo(px + cell, py + cell);
      }
      if (x === cols - 1 && walls.e) {
        ctx.moveTo(px + cell, py);
        ctx.lineTo(px + cell, py + cell);
      }
    }
  }
  ctx.stroke();

  const centre = (x, y) => [ox + (x + 0.5) * cell, oy + (y + 0.5) * cell];
  const dot = (x, y, radius, colour) => {
    const [px, py] = centre(x, y);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  };

  // The gate, once its cell is known or the compass marks it.
  const compassOn = state.compassUntil > state.elapsed;
  if (exploredAt(maze.exit[0], maze.exit[1]) || compassOn) {
    const [px, py] = centre(maze.exit[0], maze.exit[1]);
    const s = Math.max(3, cell * 0.7);
    ctx.fillStyle = state.hasKey ? '#7dff9e' : '#f2c94c';
    ctx.fillRect(px - s / 2, py - s / 2, s, s);
    ctx.strokeStyle = '#0b0e1a';
    ctx.lineWidth = 1;
    ctx.strokeRect(px - s / 2, py - s / 2, s, s);
  }
  // The key, once its cell is known and it is still there.
  if (!state.hasKey && exploredAt(maze.key[0], maze.key[1])) dot(maze.key[0], maze.key[1], Math.max(2, cell * 0.28), '#f2c94c');
  // Embers still waiting, once their cells are known.
  for (const ember of maze.embers) {
    if (!ember.taken && exploredAt(ember.x, ember.y)) dot(ember.x, ember.y, Math.max(1.5, cell * 0.2), '#ff9a3d');
  }
  // Wisps, where the map knows them.
  for (const wisp of maze.wisps) {
    const [wx, wy] = [wisp.route[Math.floor(wisp.pos)][0], wisp.route[Math.floor(wisp.pos)][1]];
    if (exploredAt(wx, wy)) dot(wx, wy, Math.max(1.5, cell * 0.22), '#cfe8ff');
  }
  // The player, always.
  const [px, py] = centre(state.player.cell[0], state.player.cell[1]);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.5, cell * 0.34), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0b0e1a';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.strokeRect(ox, oy, w, h);
  ctx.restore();

  return explored / (cols * rows);
}
