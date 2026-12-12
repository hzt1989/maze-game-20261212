// Everything the eye sees: the maze, the lantern light and the dark around
// it, the HUD, the side panel with its map, and the six screens. The
// renderer never changes the world; it only paints the state it is given.
//
// The canvas shows a fixed 1280x720 logical field, scaled to the window and
// letterboxed, so the game looks the same on any desktop window.

import {
  FIELD, FONT, HUD_BAR, LIGHT, MAZE_AREA, PALETTE, SIDE_PANEL,
} from './config.js';
import { drawMinimap } from './minimap.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_CLEAR = 'clear';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatTotal(seconds) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const fog = document.createElement('canvas');
  fog.width = FIELD.width;
  fog.height = FIELD.height;
  const fctx = fog.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = window.innerWidth;
    const cssH = window.innerHeight;
    const width = Math.round(cssW * dpr);
    const height = Math.round(cssH * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    scale = Math.min(cssW / FIELD.width, cssH / FIELD.height);
    offsetX = (cssW - FIELD.width * scale) / 2;
    offsetY = (cssH - FIELD.height * scale) / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = PALETTE.page;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
  }

  /** Window (client) coordinates back to the logical 1280x720 field. */
  function logicalFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  // ---- small drawing helpers ------------------------------------------------

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function heartPath(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.1, y, x - s * 0.55, y - s * 0.9, x, y - s * 0.25);
    ctx.bezierCurveTo(x + s * 0.55, y - s * 0.9, x + s * 1.1, y, x, y + s * 0.9);
    ctx.closePath();
  }

  function flame(x, y, size, flicker) {
    const wobble = 1 + flicker * 0.25;
    ctx.beginPath();
    ctx.moveTo(x, y - size * wobble);
    ctx.bezierCurveTo(x + size * 0.7, y - size * 0.3, x + size * 0.55, y + size * 0.55, x, y + size * 0.6);
    ctx.bezierCurveTo(x - size * 0.55, y + size * 0.55, x - size * 0.7, y - size * 0.3, x, y - size * wobble);
    ctx.closePath();
  }

  function glowSpot(x, y, radius, colour, alpha) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, colour);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // ---- the maze --------------------------------------------------------------

  function drawFloor(state) {
    const { maze, cs, ox, oy } = state;
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
        ctx.fillRect(ox + x * cs, oy + y * cs, cs + 0.5, cs + 0.5);
      }
    }
  }

  function drawWalls(state) {
    const { maze, cs, ox, oy } = state;
    const t = Math.max(3, cs * 0.18);
    const half = t / 2;
    ctx.fillStyle = PALETTE.wall;
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const cell = maze.cells[y][x];
        const px = ox + x * cs;
        const py = oy + y * cs;
        if (cell.n) ctx.fillRect(px - half, py - half, cs + t, t);
        if (cell.w) ctx.fillRect(px - half, py - half, t, cs + t);
        if (y === maze.rows - 1 && cell.s) ctx.fillRect(px - half, py + cs - half, cs + t, t);
        if (x === maze.cols - 1 && cell.e) ctx.fillRect(px + cs - half, py - half, t, cs + t);
      }
    }
    // A lighter spine down each wall, so corridors read at a glance.
    ctx.fillStyle = PALETTE.wallEdge;
    const thin = Math.max(1, t * 0.32);
    for (let y = 0; y < maze.rows; y += 1) {
      for (let x = 0; x < maze.cols; x += 1) {
        const cell = maze.cells[y][x];
        const px = ox + x * cs;
        const py = oy + y * cs;
        if (cell.n) ctx.fillRect(px, py - thin / 2, cs, thin);
        if (cell.w) ctx.fillRect(px - thin / 2, py, thin, cs);
        if (y === maze.rows - 1 && cell.s) ctx.fillRect(px, py + cs - thin / 2, cs, thin);
        if (x === maze.cols - 1 && cell.e) ctx.fillRect(px + cs - thin / 2, py, thin, cs);
      }
    }
  }

  function drawExit(state, time) {
    const { maze, cs, ox, oy } = state;
    const [ex, ey] = [maze.exit[0], maze.exit[1]];
    const cx = ox + (ex + 0.5) * cs;
    const cy = oy + (ey + 0.5) * cs;
    const r = cs * 0.42;
    const unlocked = state.hasKey;
    const pulse = 0.75 + 0.25 * Math.sin(time * 3);
    glowSpot(cx, cy, cs * 1.6, unlocked ? 'rgba(125,255,158,0.55)' : 'rgba(242,201,76,0.4)', pulse);
    // The arch: two posts and a rounded top.
    ctx.save();
    ctx.lineWidth = Math.max(2, cs * 0.09);
    ctx.strokeStyle = unlocked ? PALETTE.exitGreen : PALETTE.gold;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.1, r, Math.PI, 0);
    ctx.moveTo(cx - r, cy - r * 0.1);
    ctx.lineTo(cx - r, cy + r * 0.7);
    ctx.moveTo(cx + r, cy - r * 0.1);
    ctx.lineTo(cx + r, cy + r * 0.7);
    ctx.stroke();
    if (unlocked) {
      const gradient = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
      gradient.addColorStop(0, 'rgba(255,215,106,0.9)');
      gradient.addColorStop(1, 'rgba(125,255,158,0.9)');
      ctx.fillStyle = gradient;
      ctx.globalAlpha = 0.35 + 0.3 * pulse;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.1, r * 0.85, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - r * 0.85, cy - r * 0.1, r * 1.7, r * 0.8);
      ctx.globalAlpha = 1;
    } else {
      // Chained shut: three bars and a padlock.
      ctx.strokeStyle = '#8b93a3';
      ctx.lineWidth = Math.max(2, cs * 0.07);
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.8, cy + i * r * 0.35);
        ctx.lineTo(cx + r * 0.8, cy + i * r * 0.35);
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.15, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawKey(state, time) {
    const { maze, cs, ox, oy } = state;
    if (state.hasKey) return;
    const cx = ox + (maze.key[0] + 0.5) * cs;
    const cy = oy + (maze.key[1] + 0.5) * cs + Math.sin(time * 2.2) * 2;
    glowSpot(cx, cy, cs * 0.9, 'rgba(242,201,76,0.5)', 0.9);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.6);
    ctx.strokeStyle = PALETTE.goldBright;
    ctx.fillStyle = PALETTE.gold;
    ctx.lineWidth = Math.max(2, cs * 0.06);
    ctx.beginPath();
    ctx.arc(-cs * 0.22, 0, cs * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillRect(-cs * 0.08, -cs * 0.045, cs * 0.42, cs * 0.09);
    ctx.fillRect(cs * 0.24, -cs * 0.045, cs * 0.06, cs * 0.2);
    ctx.fillRect(cs * 0.34, -cs * 0.045, cs * 0.06, cs * 0.14);
    ctx.restore();
  }

  function drawPickups(state, time) {
    const { maze, cs, ox, oy } = state;
    for (const ember of maze.embers) {
      if (ember.taken) continue;
      const cx = ox + (ember.x + 0.5) * cs;
      const cy = oy + (ember.y + 0.5) * cs;
      const flicker = Math.sin(time * 6 + ember.x * 3 + ember.y * 5) * 0.5 + 0.5;
      glowSpot(cx, cy, cs * 0.7, 'rgba(255,154,61,0.55)', 0.5 + flicker * 0.4);
      ctx.fillStyle = PALETTE.ember;
      flame(cx, cy, cs * 0.22, flicker);
      ctx.fill();
      ctx.fillStyle = PALETTE.emberCore;
      flame(cx, cy + cs * 0.06, cs * 0.11, flicker);
      ctx.fill();
    }
    for (const glass of maze.hourglasses) {
      if (glass.taken) continue;
      const cx = ox + (glass.x + 0.5) * cs;
      const cy = oy + (glass.y + 0.5) * cs + Math.sin(time * 2 + glass.x) * 2;
      glowSpot(cx, cy, cs * 0.7, 'rgba(95,227,224,0.45)', 0.8);
      ctx.strokeStyle = PALETTE.cyan;
      ctx.fillStyle = 'rgba(95,227,224,0.35)';
      ctx.lineWidth = Math.max(1.5, cs * 0.05);
      const s = cs * 0.26;
      ctx.beginPath();
      ctx.moveTo(cx - s, cy - s);
      ctx.lineTo(cx + s, cy - s);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s, cy + s);
      ctx.lineTo(cx + s, cy + s);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    for (const compass of maze.compasses) {
      if (compass.taken) continue;
      const cx = ox + (compass.x + 0.5) * cs;
      const cy = oy + (compass.y + 0.5) * cs + Math.sin(time * 2 + compass.y) * 2;
      glowSpot(cx, cy, cs * 0.7, 'rgba(110,198,255,0.45)', 0.8);
      ctx.strokeStyle = PALETTE.compass;
      ctx.lineWidth = Math.max(1.5, cs * 0.05);
      ctx.beginPath();
      ctx.arc(cx, cy, cs * 0.26, 0, Math.PI * 2);
      ctx.stroke();
      const angle = time * 0.8;
      ctx.fillStyle = PALETTE.compass;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * cs * 0.2, cy + Math.sin(angle) * cs * 0.2);
      ctx.lineTo(cx + Math.cos(angle + 2.6) * cs * 0.1, cy + Math.sin(angle + 2.6) * cs * 0.1);
      ctx.lineTo(cx + Math.cos(angle - 2.6) * cs * 0.1, cy + Math.sin(angle - 2.6) * cs * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawSpikes(state) {
    const { maze, cs, ox, oy } = state;
    for (const spike of maze.spikes) {
      const cx = ox + (spike.x + 0.5) * cs;
      const cy = oy + (spike.y + 0.5) * cs;
      ctx.fillStyle = spike.armed ? PALETTE.spike : '#4a5468';
      const s = cs * 0.3;
      for (let i = -1; i <= 1; i += 1) {
        const tipX = cx + i * s * 0.7;
        ctx.beginPath();
        ctx.moveTo(tipX, cy - s * 0.55);
        ctx.lineTo(tipX - s * 0.28, cy + s * 0.45);
        ctx.lineTo(tipX + s * 0.28, cy + s * 0.45);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawTorches(state, time) {
    const { maze, cs, ox, oy } = state;
    for (const torch of maze.torches) {
      const cx = ox + (torch.x + 0.5) * cs;
      const cy = oy + (torch.y + 0.5) * cs;
      const flicker = Math.sin(time * 7 + torch.phase) * 0.5 + 0.5;
      glowSpot(cx, cy, cs * 1.1, 'rgba(255,170,60,0.5)', 0.45 + flicker * 0.35);
      ctx.fillStyle = '#3a2c1c';
      ctx.fillRect(cx - cs * 0.05, cy - cs * 0.08, cs * 0.1, cs * 0.3);
      ctx.fillStyle = '#ff8c2e';
      flame(cx, cy - cs * 0.12, cs * 0.2, flicker);
      ctx.fill();
      ctx.fillStyle = '#ffd23d';
      flame(cx, cy - cs * 0.06, cs * 0.1, flicker);
      ctx.fill();
    }
  }

  function drawWisps(state, world, time) {
    const { cs } = state;
    for (const wisp of state.maze.wisps) {
      const [wx, wy] = world.wispPosition(wisp);
      const bob = Math.sin(time * 3 + wisp.route.length) * cs * 0.06;
      glowSpot(wx, wy + bob, cs * 0.9, 'rgba(207,232,255,0.5)', 0.8);
      ctx.fillStyle = 'rgba(207,232,255,0.35)';
      ctx.beginPath();
      ctx.arc(wx, wy + bob + cs * 0.08, cs * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eef6ff';
      ctx.beginPath();
      ctx.arc(wx, wy + bob, cs * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b0e1a';
      ctx.beginPath();
      ctx.arc(wx - cs * 0.07, wy + bob - cs * 0.02, cs * 0.035, 0, Math.PI * 2);
      ctx.arc(wx + cs * 0.07, wy + bob - cs * 0.02, cs * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer(state, time) {
    const { cs } = state;
    const p = state.player;
    if (p.invuln > 0 && Math.floor(time * 12) % 2 === 0) return; // hurt blink
    const bob = p.moving ? Math.sin(p.walkPhase) * cs * 0.04 : 0;
    const px = p.px;
    const py = p.py + bob;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(px, p.py + cs * 0.34, cs * 0.26, cs * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak: a hooded figure, drawn from canvas shapes only.
    ctx.fillStyle = '#37a89e';
    ctx.beginPath();
    ctx.moveTo(px, py - cs * 0.34);
    ctx.bezierCurveTo(px + cs * 0.3, py - cs * 0.2, px + cs * 0.34, py + cs * 0.28, px + cs * 0.2, py + cs * 0.34);
    ctx.lineTo(px - cs * 0.2, py + cs * 0.34);
    ctx.bezierCurveTo(px - cs * 0.34, py + cs * 0.28, px - cs * 0.3, py - cs * 0.2, px, py - cs * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0f3d39';
    ctx.lineWidth = Math.max(1, cs * 0.04);
    ctx.stroke();
    // Hood and the dark face inside it.
    ctx.fillStyle = '#23847c';
    ctx.beginPath();
    ctx.arc(px, py - cs * 0.16, cs * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b0e1a';
    ctx.beginPath();
    ctx.arc(px + p.faceX * cs * 0.03, py - cs * 0.14, cs * 0.11, 0, Math.PI * 2);
    ctx.fill();
    // The lantern, swinging a little as its bearer walks.
    const swing = p.moving ? Math.sin(p.walkPhase) * 0.12 : 0.05;
    const lx = px + p.faceX * cs * 0.34;
    const ly = py + cs * 0.05 + swing * cs;
    glowSpot(lx, ly, cs * 0.75, 'rgba(255,200,90,0.7)', 1);
    ctx.strokeStyle = '#8a6d2f';
    ctx.lineWidth = Math.max(1.5, cs * 0.05);
    ctx.beginPath();
    ctx.moveTo(px + p.faceX * cs * 0.2, py + cs * 0.05);
    ctx.lineTo(lx, ly - cs * 0.1);
    ctx.stroke();
    ctx.fillStyle = '#3a2c1c';
    ctx.fillRect(lx - cs * 0.09, ly - cs * 0.12, cs * 0.18, cs * 0.24);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(lx, ly, cs * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawParticles(state) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of state.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- the dark ---------------------------------------------------------------

  function drawFog(state, world, screen) {
    const { cs } = state;
    fctx.clearRect(0, 0, FIELD.width, FIELD.height);
    fctx.globalCompositeOperation = 'source-over';
    fctx.fillStyle = 'rgba(2,4,12,0.94)';
    fctx.fillRect(0, 0, FIELD.width, FIELD.height);
    fctx.globalCompositeOperation = 'destination-out';
    const punch = (x, y, radius) => {
      const gradient = fctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(0,0,0,1)');
      gradient.addColorStop(0.55, 'rgba(0,0,0,0.9)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      fctx.fillStyle = gradient;
      fctx.beginPath();
      fctx.arc(x, y, radius, 0, Math.PI * 2);
      fctx.fill();
    };
    punch(state.player.px, state.player.py, world.lightRadius() * cs);
    for (const torch of state.maze.torches) {
      const flicker = 0.9 + 0.2 * Math.sin(state.elapsed * 7 + torch.phase);
      const [tx, ty] = world.cellCentre(torch.x, torch.y);
      punch(tx, ty, LIGHT.torch * cs * flicker);
    }
    if (state.compassUntil > state.elapsed) {
      const [ex, ey] = world.cellCentre(state.maze.exit[0], state.maze.exit[1]);
      punch(ex, ey, LIGHT.exit * cs);
    }
    ctx.drawImage(fog, 0, 0);
    // Warm light spilling from the lantern, over the dark.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowSpot(state.player.px, state.player.py, world.lightRadius() * cs * 0.9, 'rgba(255,190,90,0.10)', 1);
    ctx.restore();
  }

  // ---- HUD and side panel ------------------------------------------------------

  function drawHud(state, ui) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(HUD_BAR.x, HUD_BAR.y, HUD_BAR.width, HUD_BAR.height);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(HUD_BAR.x, HUD_BAR.y + HUD_BAR.height - 2, HUD_BAR.width, 2);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.goldBright;
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText('LANTERN LABYRINTH', 20, 29);

    const items = [];
    items.push({ label: 'LEVEL', value: `${state.level} / 8`, x: 300 });
    const lowTime = state.timeLeft <= 15;
    items.push({
      label: 'TIME', value: formatTime(state.timeLeft), x: 420,
      colour: lowTime && Math.floor(state.elapsed * 2) % 2 === 0 ? PALETTE.danger : PALETTE.text,
    });
    items.push({ label: 'SCORE', value: String(state.score), x: 540 });
    items.push({ label: 'EMBERS', value: `${state.embersGot}/${state.maze.embers.length}`, x: 660 });
    items.push({
      label: 'KEY', value: state.hasKey ? '✓' : '—', x: 770,
      colour: state.hasKey ? PALETTE.goldBright : PALETTE.muted,
    });
    items.push({ label: 'MOVES', value: String(state.moves), x: 850 });
    items.push({ label: 'BEST', value: String(ui.best), x: 950 });
    ctx.font = `600 11px ${FONT}`;
    for (const item of items) {
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(item.label, item.x, 18);
      ctx.fillStyle = item.colour ?? PALETTE.text;
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(item.value, item.x, 40);
      ctx.font = `600 11px ${FONT}`;
    }
    // Hearts, top right.
    for (let i = 0; i < 3; i += 1) {
      const hx = 1060 + i * 30;
      heartPath(hx + 10, 30, 9);
      ctx.fillStyle = i < state.hearts ? PALETTE.heart : '#2a3040';
      ctx.fill();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText(ui.muted ? 'SOUND OFF  (M)' : 'SOUND ON  (M)', 1260, 29);
    ctx.textAlign = 'left';
  }

  function wrapText(text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    let cy = y;
    for (const word of words) {
      const test = line === '' ? word : `${line} ${word}`;
      if (ctx.measureText(test).width > maxWidth && line !== '') {
        ctx.fillText(line, x, cy);
        line = word;
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line !== '') ctx.fillText(line, x, cy);
    return cy + lineHeight;
  }

  function drawSidePanel(state, world, ui) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(SIDE_PANEL.x, SIDE_PANEL.y, SIDE_PANEL.width, SIDE_PANEL.height);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(SIDE_PANEL.x, SIDE_PANEL.y, SIDE_PANEL.width, SIDE_PANEL.height);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('MAP — FILLS AS YOU EXPLORE', SIDE_PANEL.x + 14, SIDE_PANEL.y + 20);

    const explored = drawMinimap(ctx, state, {
      x: SIDE_PANEL.x + 14,
      y: SIDE_PANEL.y + 34,
      width: SIDE_PANEL.width - 28,
      height: 210,
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText(`Explored ${Math.round(explored * 100)}%`, SIDE_PANEL.x + 14, SIDE_PANEL.y + 262);

    // Compass arrow: while it lasts, it points at the gate from the player.
    const compassOn = state.compassUntil > state.elapsed;
    let y = SIDE_PANEL.y + 292;
    if (compassOn) {
      const [ex, ey] = world.cellCentre(state.maze.exit[0], state.maze.exit[1]);
      const angle = Math.atan2(ey - state.player.py, ex - state.player.px);
      const ax = SIDE_PANEL.x + 30;
      const ay = y;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.fillStyle = PALETTE.compass;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = PALETTE.compass;
      ctx.font = `700 13px ${FONT}`;
      ctx.fillText(`Gate this way — ${Math.ceil(state.compassUntil - state.elapsed)}s`, SIDE_PANEL.x + 48, y);
      y += 26;
    }

    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(SIDE_PANEL.x + 14, y, SIDE_PANEL.width - 28, 1);
    y += 22;
    // Legend.
    const legend = [
      { colour: '#f2c94c', text: 'Gate (locked until you hold the key)' },
      { colour: '#ff9a3d', text: 'Ember  +10  ·  hides in dead ends' },
      { colour: '#cfe8ff', text: 'Wisp  ·  costs a heart on touch' },
      { colour: '#9aa7c4', text: 'Spikes  ·  costs a heart on touch' },
    ];
    ctx.font = `600 12px ${FONT}`;
    for (const entry of legend) {
      ctx.fillStyle = entry.colour;
      ctx.beginPath();
      ctx.arc(SIDE_PANEL.x + 20, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(entry.text, SIDE_PANEL.x + 32, y);
      y += 20;
    }
    y += 8;
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(SIDE_PANEL.x + 14, y, SIDE_PANEL.width - 28, 1);
    y += 22;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText('YOUR TASK', SIDE_PANEL.x + 14, y);
    y += 20;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 13px ${FONT}`;
    y = wrapText('Find the brass key, then reach the golden gate before the lantern burns down.', SIDE_PANEL.x + 14, y, SIDE_PANEL.width - 28, 18);
    y += 14;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText('CONTROLS', SIDE_PANEL.x + 14, y);
    y += 18;
    ctx.fillStyle = PALETTE.text;
    y = wrapText('WASD / arrows — walk. Click a cell — walk there. P — pause. M — mute. R — restart the maze.', SIDE_PANEL.x + 14, y, SIDE_PANEL.width - 28, 17);
    void ui;
  }

  function drawToasts(state) {
    const now = state.elapsed;
    const live = state.toasts.filter((t) => t.until > now);
    live.forEach((toast, i) => {
      const alpha = clamp((toast.until - now) / 0.6, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `600 15px ${FONT}`;
      const width = ctx.measureText(toast.text).width + 28;
      const x = MAZE_AREA.x + (MAZE_AREA.width - width) / 2;
      const y = MAZE_AREA.y + MAZE_AREA.height - 34 - i * 34;
      ctx.fillStyle = 'rgba(10,13,26,0.9)';
      roundRect(x, y, width, 26, 13);
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = PALETTE.goldBright;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(toast.text, x + width / 2, y + 14);
      ctx.restore();
    });
    ctx.textAlign = 'left';
  }

  // ---- screens ---------------------------------------------------------------

  function drawPanel(x, y, w, h, title, accent) {
    ctx.fillStyle = 'rgba(10,13,26,0.94)';
    roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = accent ?? PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = accent ?? PALETTE.goldBright;
    ctx.font = `800 30px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, x + w / 2, y + 44);
    ctx.textAlign = 'left';
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(4,6,16,0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 640;
    const h = 420;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2 - 10;
    drawPanel(x, y, w, h, 'LANTERN LABYRINTH', PALETTE.gold);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText('Eight mazes. One lantern. Find the key, reach the gate.', x + w / 2, y + 92);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 14px ${FONT}`;
    const lines = [
      'Your lantern lights only a little of the dark — the map fills as you explore.',
      'Embers hide in dead ends. Wisps and spikes cost a heart. The clock costs one too.',
      'An hourglass adds 15 seconds; a compass points at the gate for 8 seconds.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, x + w / 2, y + 132 + i * 24));
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText('WASD / arrows to walk  ·  click a cell to walk there  ·  P pause  ·  M mute  ·  R restart', x + w / 2, y + 226);
    ctx.fillStyle = PALETTE.goldBright;
    ctx.font = `800 19px ${FONT}`;
    const pulse = 0.65 + 0.35 * Math.sin(state.elapsed * 3);
    ctx.globalAlpha = pulse;
    ctx.fillText('Press SPACE or click to begin', x + w / 2, y + 290);
    ctx.globalAlpha = 1;
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText(`Best score: ${best}`, x + w / 2, y + 330);
    } else {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText('No run yet — the labyrinth is waiting.', x + w / 2, y + 330);
    }
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(4,6,16,0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    drawPanel(440, 260, 400, 200, 'PAUSED', PALETTE.muted);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText('The lantern waits. Press P to carry on.', 640, 350);
    ctx.textAlign = 'left';
  }

  function drawClear(state) {
    const clear = state.lastClear;
    const w = 520;
    const h = 380;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    drawPanel(x, y, w, h, `LEVEL ${clear.level} CLEAR!`, PALETTE.exitGreen);
    const rows = [
      ['Time in the maze', formatTotal(clear.timeUsed)],
      ['Steps taken', String(clear.moves)],
      ['Embers gathered', `${clear.embers} / ${clear.embersTotal}`],
      ['Time bonus', `+${clear.bonus}`],
      ['Score', String(clear.score)],
    ];
    ctx.textAlign = 'left';
    rows.forEach(([label, value], i) => {
      const ry = y + 104 + i * 34;
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 15px ${FONT}`;
      ctx.fillText(label, x + 48, ry);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 16px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(value, x + w - 48, ry);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.goldBright;
    ctx.font = `800 17px ${FONT}`;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(state.elapsed * 3);
    ctx.fillText(state.level >= 8 ? 'Press SPACE for the ending' : 'Press SPACE for the next maze', x + w / 2, y + h - 40);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawOver(state, best) {
    const w = 520;
    const h = 340;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    drawPanel(x, y, w, h, 'THE LANTERN GOES OUT', PALETTE.danger);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText(`You reached level ${state.level} with ${state.score} points.`, x + w / 2, y + 104);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`Best score: ${best}`, x + w / 2, y + 140);
    ctx.fillStyle = PALETTE.goldBright;
    ctx.font = `800 17px ${FONT}`;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(state.elapsed * 3);
    ctx.fillText('Press SPACE to try again', x + w / 2, y + h - 44);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawWin(state, ui) {
    const w = 560;
    const h = 400;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    drawPanel(x, y, w, h, 'YOU ESCAPED THE LABYRINTH', PALETTE.exitGreen);
    const rows = [
      ['Total time', formatTotal(state.totalTime)],
      ['Total steps', String(state.moves)],
      ['Final score', String(state.score)],
      ['Best score', String(Math.max(ui.best, state.score))],
    ];
    if (ui.bestTime > 0) rows.push(['Best escape time', formatTotal(Math.min(ui.bestTime, state.totalTime))]);
    ctx.textAlign = 'left';
    rows.forEach(([label, value], i) => {
      const ry = y + 104 + i * 34;
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 15px ${FONT}`;
      ctx.fillText(label, x + 48, ry);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 16px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(value, x + w - 48, ry);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.goldBright;
    ctx.font = `800 17px ${FONT}`;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(state.elapsed * 3);
    ctx.fillText('Press SPACE to play again', x + w / 2, y + h - 44);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  // ---- the frame ---------------------------------------------------------------

  function draw(state, world, screen, ui) {
    const time = state.elapsed;
    fitCanvas();
    const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.backdropTop);
    gradient.addColorStop(1, PALETTE.backdropBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    drawFloor(state);
    drawWalls(state);
    drawExit(state, time);
    drawKey(state, time);
    drawPickups(state, time);
    drawSpikes(state);
    drawTorches(state, time);
    drawWisps(state, world, time);
    drawPlayer(state, time);
    drawParticles(state);

    if (screen === SCREEN_TITLE) {
      drawHud(state, ui);
      drawSidePanel(state, world, ui);
      drawTitle(state, ui.best);
      return;
    }
    drawFog(state, world, screen);
    drawHud(state, ui);
    drawSidePanel(state, world, ui);
    drawToasts(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_CLEAR) drawClear(state);
    else if (screen === SCREEN_OVER) drawOver(state, ui.best);
    else if (screen === SCREEN_WIN) drawWin(state, ui);
  }

  return { draw, logicalFromClient };
}
