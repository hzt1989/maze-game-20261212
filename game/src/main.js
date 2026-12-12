// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between six screens: title,
// play, paused, level clear, game over and victory.
//
// ?seed=N fixes the maze layout. ?shot=start|play|map|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. ?lives=N starts a run with N hearts.

import { BEST_KEY, BEST_TIME_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_CLEAR, EVENT_HURT, EVENT_KEY, EVENT_OVER, EVENT_PICKUP,
  EVENT_TIMEOUT, EVENT_WIN,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer, SCREEN_CLEAR, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY,
  SCREEN_TITLE, SCREEN_WIN,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const ZERO = { x: 0, y: 0 };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const livesParam = Number.parseInt(params.get('lives') ?? '', 10);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
if (Number.isInteger(livesParam) && livesParam >= 1 && livesParam <= 9) world.setLives(livesParam);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readNumber(key) {
  try {
    return Number.parseInt(window.localStorage.getItem(key) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveNumber(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const ui = { best: scene.best, muted: audio.isMuted(), bestTime: readNumber(BEST_TIME_KEY) };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, world, scene.screen, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput();
  let screen = SCREEN_TITLE;
  let best = readNumber(BEST_KEY);
  let bestTime = readNumber(BEST_TIME_KEY);
  let accumulator = 0;
  let last = performance.now();
  let lastStepSound = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function ui() {
    return { best, muted: audio.isMuted(), bestTime };
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Three hearts. Find the brass key, then reach the golden gate.');
  }

  function finishRun() {
    if (world.state.score > best) {
      best = world.state.score;
      saveNumber(BEST_KEY, best);
    }
    if (world.state.status === 'win') {
      screen = SCREEN_WIN;
      if (bestTime === 0 || world.state.totalTime < bestTime) {
        bestTime = world.state.totalTime;
        saveNumber(BEST_TIME_KEY, Math.round(bestTime));
      }
      announce(`You escaped the labyrinth. Score ${world.state.score}.`);
    } else {
      screen = SCREEN_OVER;
      announce(`Game over. Score ${world.state.score}. Best ${best}.`);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen === SCREEN_PLAY) {
      world.restartLevel();
      audio.click();
      announce('Maze restarted.');
    }
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startGame();
    else if (actions & ACTION_CONFIRM && (screen === SCREEN_OVER || screen === SCREEN_WIN)) startGame();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_CLEAR) {
      const events = world.nextLevel();
      audio.click();
      if (events & EVENT_WIN) finishRun();
      else {
        screen = SCREEN_PLAY;
        announce(`Level ${world.state.level}. Find the key, then the gate.`);
      }
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, ZERO, true);
      return;
    }
    const events = world.step(STEP, input.direction());
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_KEY) audio.key();
    if (events & EVENT_HURT) audio.hurt();
    if (events & EVENT_TIMEOUT) audio.timeout();
    if (events & EVENT_CLEAR) {
      audio.clear();
      screen = SCREEN_CLEAR;
      announce(`Level clear. Bonus ${world.state.lastClear.bonus}. Score ${world.state.score}.`);
    } else if (events & EVENT_OVER) {
      finishRun();
    }
    const player = world.state.player;
    if (player.moving && world.state.elapsed - lastStepSound > 0.45) {
      lastStepSound = world.state.elapsed;
      audio.step();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, world, screen, ui());
  }

  // A click on a maze cell walks the lantern-bearer there; anywhere else on
  // a still screen is the same as pressing Space.
  canvas.addEventListener('pointerdown', (event) => {
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN || screen === SCREEN_CLEAR) {
      // Let the loop's confirm handling take it: queue a synthetic confirm.
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const point = renderer.logicalFromClient(event.clientX, event.clientY);
    const maze = world.state.maze;
    const cx = Math.floor((point.x - world.state.ox) / world.state.cs);
    const cy = Math.floor((point.y - world.state.oy) / world.state.cs);
    if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return;
    world.walkToCell([cx, cy]);
  });

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lantern Labyrinth. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

// Handles for headless play-testing: the state, the world and the screen.
window.__lantern = {
  world,
  get state() {
    return world.state;
  },
};
