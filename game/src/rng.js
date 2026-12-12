// rng.js — deterministic seeded random numbers for Lantern Labyrinth.
// Every maze, key, tool and enemy placement comes from one seed, so a run
// can be replayed exactly and screenshots stage the same maze every time.

/**
 * Create a small fast seeded generator (mulberry32 family).
 * The same seed always yields the same stream of numbers in [0, 1).
 */
export function createRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    nextFloat,
    /** Integer in [min, max], both ends included. */
    nextInt(min, max) {
      return min + Math.floor(nextFloat() * (max - min + 1));
    },
    /** Pick one element of a non-empty array. */
    pick(items) {
      return items[Math.floor(nextFloat() * items.length)];
    },
    /** True with the given probability (0..1). */
    chance(probability) {
      return nextFloat() < probability;
    },
    /** In-place Fisher-Yates shuffle driven by this generator. */
    shuffle(items) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(nextFloat() * (i + 1));
        const tmp = items[i];
        items[i] = items[j];
        items[j] = tmp;
      }
      return items;
    },
  };
}

/**
 * Mix a base seed with a level number so each of the five levels gets its
 * own maze while the whole run stays reproducible from one seed.
 */
export function seedForLevel(baseSeed, levelIndex) {
  let h = (baseSeed >>> 0) ^ 0x85ebca6b;
  h = Math.imul(h ^ (levelIndex + 1), 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Read an integer seed from a query string, with a friendly default. */
export function seedFromQuery(search, fallback = 20261212) {
  const params = new URLSearchParams(search || "");
  const raw = params.get("seed");
  if (raw === null) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value >>> 0 : fallback;
}

/** Read the screenshot staging mode from a query string, if present. */
export function shotFromQuery(search) {
  const params = new URLSearchParams(search || "");
  const shot = params.get("shot");
  return shot ? shot.toLowerCase() : null;
}
