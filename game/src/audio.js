// All sound is synthesised with WebAudio: short oscillator blips, no audio
// files, nothing fetched. The context is created lazily on the first sound
// (a browser needs a user gesture first), and every call is guarded, so a
// page with sound blocked still plays silently.

import { MUTE_KEY } from './config.js';

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.22;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  /** One note: an oscillator that slides from `from` to `to` and fades out. */
  function note(from, to, seconds, type, volume, delay = 0) {
    if (muted || !ensure()) return;
    try {
      const start = context.currentTime + delay;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, start);
      if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + seconds);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + seconds + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      try {
        window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        // Storage can be off: the mute then lasts this visit only.
      }
      return muted;
    },
    /** A soft tick while walking, throttled by the caller. */
    step() {
      note(190, 150, 0.05, 'triangle', 0.12);
    },
    pickup() {
      note(880, 880, 0.09, 'sine', 0.5);
      note(1318, 1318, 0.14, 'sine', 0.4, 0.07);
    },
    key() {
      note(523, 523, 0.1, 'triangle', 0.5);
      note(659, 659, 0.1, 'triangle', 0.5, 0.09);
      note(784, 784, 0.16, 'triangle', 0.5, 0.18);
    },
    door() {
      note(220, 440, 0.35, 'sine', 0.45);
      note(330, 660, 0.35, 'sine', 0.3, 0.1);
    },
    hurt() {
      note(220, 70, 0.3, 'sawtooth', 0.4);
    },
    timeout() {
      note(440, 220, 0.4, 'square', 0.25);
    },
    win() {
      const line = [523, 659, 784, 1046, 1318];
      line.forEach((freq, i) => note(freq, freq, 0.22, 'triangle', 0.45, i * 0.11));
    },
    clear() {
      const line = [392, 523, 659, 784];
      line.forEach((freq, i) => note(freq, freq, 0.18, 'triangle', 0.45, i * 0.09));
    },
    click() {
      note(660, 660, 0.05, 'sine', 0.3);
    },
  };
}
