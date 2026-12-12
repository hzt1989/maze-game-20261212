// Keyboard input. Held movement keys give a steering direction; one-shot
// presses (confirm, pause, mute, restart) are queued as bit flags and taken
// once by the loop, so a press between two frames is never lost and never
// counted twice. Pointer clicks are read by main.js, which turns them into
// a walk-to cell.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);

export function createInput() {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  /** The axis of the movement key pressed most recently: it wins a tie. */
  let lastAxis = 'x';
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) {
      up = true;
      lastAxis = 'y';
    } else if (DOWN.has(event.code)) {
      down = true;
      lastAxis = 'y';
    } else if (LEFT.has(event.code)) {
      left = true;
      lastAxis = 'x';
    } else if (RIGHT.has(event.code)) {
      right = true;
      lastAxis = 'x';
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else {
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
  });

  return {
    /** The held steering direction, one axis at a time, as { x, y }. */
    direction() {
      const hx = (right ? 1 : 0) - (left ? 1 : 0);
      const hy = (down ? 1 : 0) - (up ? 1 : 0);
      if (hx !== 0 && hy !== 0) return lastAxis === 'x' ? { x: hx, y: 0 } : { x: 0, y: hy };
      if (hx !== 0) return { x: hx, y: 0 };
      return { x: 0, y: hy };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
