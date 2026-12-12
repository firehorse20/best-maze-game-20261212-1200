// audio.js — tiny WebAudio sound effects generated in code.
// No audio files: each effect is a short oscillator blip with an envelope,
// so the game stays silent until the first key press or click (as browsers
// require) and the M key mutes everything.

const NOTE = {
  step: 180,
  key: 880,
  tool: 660,
  hammer: 120,
  hurt: 140,
  door: 520,
  clear: 740,
  victory: 980,
  gameover: 90,
  tick: 1050,
};

/** Create the sound bank. Safe to call before any user gesture. */
export function createSoundBank() {
  let context = null;
  let muted = false;

  function ensureContext() {
    if (context) return context;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      context = new AudioCtor();
    } catch {
      context = null;
    }
    return context;
  }

  /** One soft blip: frequency glides from `from` to `to` over `seconds`. */
  function blip(from, to, seconds, type = "sine", volume = 0.12, delay = 0) {
    if (muted) return;
    const ctx = ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + seconds);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  /** A little two-note chime, used for keys and doors. */
  function chime(base, seconds = 0.16) {
    blip(base, base * 1.5, seconds, "triangle", 0.14);
    blip(base * 1.5, base * 2, seconds, "triangle", 0.1, 0.07);
  }

  return {
    /** Short footstep tick, quiet enough to repeat every cell. */
    step() {
      blip(NOTE.step, NOTE.step * 0.8, 0.05, "sine", 0.035);
    },
    /** Sun key collected. */
    key() {
      chime(NOTE.key);
    },
    /** A tool picked up. */
    tool() {
      chime(NOTE.tool, 0.12);
    },
    /** Hammer breaking a wall: low thud plus a crack. */
    hammer() {
      blip(NOTE.hammer, 55, 0.22, "square", 0.16);
      blip(320, 90, 0.1, "sawtooth", 0.06, 0.02);
    },
    /** Enemy touch: a dull descending buzz. */
    hurt() {
      blip(NOTE.hurt * 2, NOTE.hurt, 0.28, "sawtooth", 0.14);
    },
    /** Exit door swinging open. */
    door() {
      blip(NOTE.door, NOTE.door * 1.4, 0.3, "triangle", 0.12);
    },
    /** Level cleared jingle. */
    clear() {
      blip(NOTE.clear, NOTE.clear, 0.12, "triangle", 0.12);
      blip(NOTE.clear * 1.25, NOTE.clear * 1.25, 0.12, "triangle", 0.12, 0.1);
      blip(NOTE.clear * 1.5, NOTE.clear * 1.5, 0.22, "triangle", 0.13, 0.2);
    },
    /** Whole run won. */
    victory() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((freq, i) => blip(freq, freq, 0.24, "triangle", 0.13, i * 0.13));
      blip(NOTE.victory * 1.33, NOTE.victory * 1.33, 0.5, "triangle", 0.12, 0.55);
    },
    /** Run over: slow fall. */
    gameover() {
      blip(220, NOTE.gameover, 0.7, "triangle", 0.15);
      blip(165, 70, 0.8, "sine", 0.12, 0.15);
    },
    /** Final-seconds countdown tick. */
    tick() {
      blip(NOTE.tick, NOTE.tick, 0.05, "square", 0.05);
    },
    /** Toggle mute; returns the new muted flag. */
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    /** Warm up the context inside a user gesture handler. */
    unlock() {
      ensureContext();
    },
  };
}
