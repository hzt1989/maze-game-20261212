// Lantern Labyrinth — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The maze sits left of the side panel; the HUD bar sits above it. */
export const MAZE_AREA = { x: 16, y: 68, width: 984, height: 636 };
export const SIDE_PANEL = { x: 1016, y: 68, width: 248, height: 636 };
export const HUD_BAR = { x: 0, y: 0, width: 1280, height: 56 };

/** Maze size (cells) per level: it grows from 15x11 to 29x21. */
export const LEVELS = [
  { cols: 15, rows: 11 },
  { cols: 17, rows: 12 },
  { cols: 19, rows: 13 },
  { cols: 21, rows: 14 },
  { cols: 23, rows: 15 },
  { cols: 25, rows: 17 },
  { cols: 27, rows: 19 },
  { cols: 29, rows: 21 },
];
export const MAX_LEVEL = 8;

/** Seconds on the clock when a level starts, and what each later level adds. */
export const TIMER = { start: 90, perLevel: 10 };
export const TIME_BONUS_PER_SECOND = 5;
export const HOURGLASS_SECONDS = 15;
export const COMPASS_SECONDS = 8;

export const PLAYER = {
  /** Cells per second the lantern-bearer walks. */
  speed: 4.6,
  /** Body radius, in cells, for wall and hazard checks. */
  radius: 0.3,
  invulnerable: 1.6,
};

export const LIVES = 3;

export const POINTS = { ember: 10, key: 25 };

/** How many of each thing a level holds (ember count grows with the level). */
export const PLACEMENT = {
  embersBase: 4,
  embersPerLevel: 1,
  embersMax: 9,
  hourglasses: 1,
  hourglassesFromLevel: 5,
  compassesFromLevel: 2,
  spikesBase: 3,
  spikesPerLevel: 1,
  spikesMax: 10,
  torchesBase: 4,
  torchesPerLevel: 1,
  wispsPerTwoLevels: 1,
  wispsMax: 4,
};

/** Wisp patrol speed, in cells per second, and what each level adds. */
export const WISP = { speed: 1.35, perLevel: 0.08 };

/** Lantern light radius, in cells, and how far the eye can see at all. */
export const LIGHT = { player: 5.0, torch: 2.4, exit: 1.8, flicker: 0.06 };
/** Cells around the player that count as explored (Euclidean, in cells). */
export const EXPLORE_RADIUS = 3.2;

export const PALETTE = {
  page: '#070a14',
  backdropTop: '#0d1226',
  backdropBottom: '#070a14',
  floorA: '#1a2440',
  floorB: '#16203a',
  wall: '#3a4a75',
  wallEdge: '#5d74ad',
  wallDark: '#232e4d',
  panel: '#121829',
  panelEdge: '#2c3a61',
  text: '#eef1f5',
  muted: '#93a0c2',
  gold: '#f2c94c',
  goldBright: '#ffd76a',
  exitGreen: '#7dff9e',
  ember: '#ff9a3d',
  emberCore: '#ffd23d',
  cyan: '#5fe3e0',
  compass: '#6ec6ff',
  wisp: '#cfe8ff',
  spike: '#9aa7c4',
  heart: '#ff5d73',
  danger: '#ff6b6b',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score and best victory time are kept between visits (this browser only). */
export const BEST_KEY = 'lantern-labyrinth.best';
export const BEST_TIME_KEY = 'lantern-labyrinth.best-time';
export const MUTE_KEY = 'lantern-labyrinth.muted';
