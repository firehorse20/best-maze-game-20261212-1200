// game.js — Lantern Labyrinth run state and rules.
// One run is five mazes. Each level hides sun keys that open the exit door;
// wisps hunt by shortest path, sentries patrol fixed routes, and tools
// (torch, compass, hammer, boots) change which route is worth taking.

import { createRng, seedForLevel } from "./rng.js";
import {
  DIRECTIONS,
  bfsDistances,
  bfsPath,
  buildPatrolRoute,
  canStep,
  carvePassage,
  cellIndex,
  farthestCell,
  generateMaze,
  insideGrid,
  pickSpreadCells,
} from "./maze.js";

export const LEVEL_PLAN = [
  { width: 15, height: 11, keys: 2, seconds: 95, wisps: 1, sentries: 1 },
  { width: 18, height: 13, keys: 2, seconds: 105, wisps: 1, sentries: 2 },
  { width: 21, height: 15, keys: 3, seconds: 115, wisps: 2, sentries: 2 },
  { width: 24, height: 17, keys: 3, seconds: 125, wisps: 2, sentries: 3 },
  { width: 27, height: 19, keys: 3, seconds: 140, wisps: 3, sentries: 3 },
];

export const TOOL_INFO = {
  torch: { label: "Torch", blurb: "Lantern radius grows" },
  compass: { label: "Compass", blurb: "Arrow points to keys, then the exit" },
  hammer: { label: "Hammer", blurb: "Press H to break one wall" },
  boots: { label: "Boots", blurb: "Move faster" },
};

const PLAYER_STEP_SECONDS = 0.145;
const BOOTS_STEP_SECONDS = 0.095;
const WISP_STEP_SECONDS = 0.34;
const SENTRY_STEP_SECONDS = 0.3;
const BASE_LANTERN_RADIUS = 2.6;
const TORCH_LANTERN_RADIUS = 4.2;
const SCORE_PER_KEY = 100;
const SCORE_PER_TOOL = 40;
const SCORE_PER_LEVEL = 250;
const SCORE_PER_SECOND_LEFT = 4;

/** Fresh run state for the given base seed. */
export function createRun(baseSeed) {
  return {
    baseSeed,
    mode: "title",
    levelIndex: 0,
    hearts: 3,
    score: 0,
    totalSteps: 0,
    totalKeys: 0,
    elapsedSeconds: 0,
    level: null,
    message: "",
    messageTimer: 0,
    lastTickSecond: -1,
    endReason: "",
    finalStats: null,
  };
}

/** Build one level: maze, exit, keys, tools, enemies and fog. */
export function buildLevel(run, levelIndex) {
  const plan = LEVEL_PLAN[levelIndex];
  const rng = createRng(seedForLevel(run.baseSeed, levelIndex));
  const maze = generateMaze(plan.width, plan.height, rng);
  const start = { x: 0, y: plan.height - 1 };
  const exitCell = farthestCell(maze, start.x, start.y);
  const exit = { x: exitCell.x, y: exitCell.y };

  const spots = pickSpreadCells(
    maze, rng, plan.keys + 4 + plan.wisps + plan.sentries, start.x, start.y, [exit],
  );
  const keys = spots.slice(0, plan.keys).map((c) => ({ x: c.x, y: c.y, taken: false }));
  const toolKinds = ["torch", "compass", "hammer", "boots"];
  const tools = spots.slice(plan.keys, plan.keys + 4).map((c, i) => ({
    x: c.x, y: c.y, kind: toolKinds[i % toolKinds.length], taken: false,
  }));
  const wispSpots = spots.slice(plan.keys + 4, plan.keys + 4 + plan.wisps);
  const sentrySpots = spots.slice(
    plan.keys + 4 + plan.wisps, plan.keys + 4 + plan.wisps + plan.sentries,
  );

  const level = {
    index: levelIndex,
    plan,
    maze,
    start,
    exit,
    keys,
    tools,
    player: makeWalker(start.x, start.y),
    facing: { dx: 1, dy: 0 },
    pathQueue: [],
    keysHeld: 0,
    steps: 0,
    timeLeft: plan.seconds,
    explored: new Uint8Array(plan.width * plan.height),
    exploredCount: 0,
    heldTools: { torch: false, compass: false, hammer: 0, boots: false },
    invulnerableTimer: 0,
    brokenWalls: [],
    particles: [],
    wisps: wispSpots.map((c) => ({
      walker: makeWalker(c.x, c.y),
      repathTimer: rng.nextFloat() * 0.3,
      path: [],
      phase: rng.nextFloat() * Math.PI * 2,
    })),
    sentries: sentrySpots.map((c) => {
      const route = buildPatrolRoute(maze, rng, c.x, c.y, 6 + levelIndex);
      return {
        walker: makeWalker(c.x, c.y),
        route,
        routeIndex: 0,
        routeDirection: 1,
        phase: rng.nextFloat() * Math.PI * 2,
      };
    }),
    moveCooldown: 0,
    finished: false,
  };
  revealAround(level, start.x, start.y);
  return level;
}

/** A walker glides between cells; px/py are its drawn position. */
function makeWalker(x, y) {
  return { x, y, px: x, py: y, fromX: x, fromY: y, toX: x, toY: y, progress: 1 };
}

/** Start (or restart) a full run at level one. */
export function startRun(run, sounds) {
  run.levelIndex = 0;
  run.hearts = 3;
  run.score = 0;
  run.totalSteps = 0;
  run.totalKeys = 0;
  run.elapsedSeconds = 0;
  run.endReason = "";
  run.finalStats = null;
  run.level = buildLevel(run, 0);
  run.mode = "playing";
  setMessage(run, "Find the sun keys, then reach the glowing exit!");
  if (sounds) sounds.door();
}

/** Show a short banner message in the HUD. */
export function setMessage(run, text, seconds = 3.2) {
  run.message = text;
  run.messageTimer = seconds;
}

/** Lantern radius in cells, bigger once the torch is held. */
export function lanternRadius(level) {
  return level.heldTools.torch ? TORCH_LANTERN_RADIUS : BASE_LANTERN_RADIUS;
}

/** Mark every cell inside the lantern radius as explored (fills the minimap). */
export function revealAround(level, cx, cy) {
  const radius = lanternRadius(level);
  const reach = Math.ceil(radius);
  for (let y = cy - reach; y <= cy + reach; y++) {
    for (let x = cx - reach; x <= cx + reach; x++) {
      if (!insideGrid(level.maze.width, level.maze.height, x, y)) continue;
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > radius * radius + 0.4) continue;
      const idx = cellIndex(level.maze.width, x, y);
      if (!level.explored[idx]) {
        level.explored[idx] = 1;
        level.exploredCount++;
      }
    }
  }
}

/** Fraction of the maze explored so far, 0..1 — drives the minimap fill. */
export function exploredFraction(level) {
  return level.exploredCount / (level.maze.width * level.maze.height);
}

/** True once every sun key of the level is held and the exit stands open. */
export function exitIsOpen(level) {
  return level.keysHeld >= level.keys.length;
}

/**
 * The compass target: nearest uncollected key, or the exit once all keys
 * are held. Returns null when the compass is not held.
 */
export function compassTarget(level) {
  if (!level.heldTools.compass) return null;
  const dist = bfsDistances(level.maze, level.player.x, level.player.y);
  let best = null;
  let bestD = Infinity;
  for (const key of level.keys) {
    if (key.taken) continue;
    const d = dist[cellIndex(level.maze.width, key.x, key.y)];
    if (d >= 0 && d < bestD) {
      bestD = d;
      best = { x: key.x, y: key.y, kind: "key" };
    }
  }
  if (best) return best;
  return { x: level.exit.x, y: level.exit.y, kind: "exit" };
}

/** Queue a click-to-walk path to a cell, if a route exists. */
export function queuePathTo(level, goalX, goalY) {
  const path = bfsPath(level.maze, level.player.x, level.player.y, goalX, goalY);
  if (!path || path.length === 0) return false;
  level.pathQueue = path;
  return true;
}

/**
 * Try to move the player one cell. Keyboard input calls this directly;
 * click-to-walk feeds it from the queued path. Returns true on a step.
 */
export function tryPlayerStep(run, dx, dy, sounds) {
  const level = run.level;
  if (!level || level.player.progress < 1) return false;
  const dir = DIRECTIONS.find((d) => d.dx === dx && d.dy === dy);
  if (!dir || !canStep(level.maze, level.player.x, level.player.y, dir)) return false;
  level.facing = { dx, dy };
  beginStep(level.player, level.player.x + dx, level.player.y + dy);
  level.steps++;
  run.totalSteps++;
  if (sounds) sounds.step();
  return true;
}

/** Start gliding a walker toward an adjacent cell. */
function beginStep(walker, toX, toY) {
  walker.fromX = walker.x;
  walker.fromY = walker.y;
  walker.toX = toX;
  walker.toY = toY;
  walker.progress = 0;
}

/** Advance a walker's glide; returns true on the frame it arrives. */
function advanceWalker(walker, dt, stepSeconds) {
  if (walker.progress >= 1) {
    walker.px = walker.x;
    walker.py = walker.y;
    return false;
  }
  walker.progress = Math.min(1, walker.progress + dt / stepSeconds);
  const t = walker.progress;
  walker.px = walker.fromX + (walker.toX - walker.fromX) * t;
  walker.py = walker.fromY + (walker.toY - walker.fromY) * t;
  if (walker.progress >= 1) {
    walker.x = walker.toX;
    walker.y = walker.toY;
    walker.px = walker.x;
    walker.py = walker.y;
    return true;
  }
  return false;
}

/** Player step duration, shortened by the boots. */
function playerStepSeconds(level) {
  return level.heldTools.boots ? BOOTS_STEP_SECONDS : PLAYER_STEP_SECONDS;
}

/**
 * Use the hammer: break the wall the player faces (or the first breakable
 * neighbouring wall), opening a shortcut. Limited uses per pickup.
 */
export function useHammer(run, sounds) {
  const level = run.level;
  if (!level || level.heldTools.hammer <= 0) return false;
  const ordered = [...DIRECTIONS].sort((a, b) => {
    const aFace = a.dx === level.facing.dx && a.dy === level.facing.dy ? 0 : 1;
    const bFace = b.dx === level.facing.dx && b.dy === level.facing.dy ? 0 : 1;
    return aFace - bFace;
  });
  for (const dir of ordered) {
    const nx = level.player.x + dir.dx;
    const ny = level.player.y + dir.dy;
    if (!insideGrid(level.maze.width, level.maze.height, nx, ny)) continue;
    if (canStep(level.maze, level.player.x, level.player.y, dir)) continue;
    carvePassage(level.maze.walls, level.maze.width, level.player.x, level.player.y, dir);
    level.brokenWalls.push({
      x: level.player.x, y: level.player.y, dx: dir.dx, dy: dir.dy, age: 0,
    });
    spawnParticles(level, (level.player.x + nx) / 2, (level.player.y + ny) / 2, 16, "#f4c95d");
    level.heldTools.hammer--;
    setMessage(run, `Wall broken! Hammer uses left: ${level.heldTools.hammer}`);
    if (sounds) sounds.hammer();
    return true;
  }
  setMessage(run, "No breakable wall beside you.");
  return false;
}

/** A burst of sparks at a cell-space position. */
export function spawnParticles(level, x, y, count, colour) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 0.8 + Math.random() * 1.6;
    level.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.55 + Math.random() * 0.3,
      age: 0,
      colour,
    });
  }
}

/** Collect whatever lies on the player's current cell. */
function collectAtPlayer(run, sounds) {
  const level = run.level;
  const px = level.player.x;
  const py = level.player.y;
  for (const key of level.keys) {
    if (!key.taken && key.x === px && key.y === py) {
      key.taken = true;
      level.keysHeld++;
      run.totalKeys++;
      run.score += SCORE_PER_KEY;
      spawnParticles(level, px, py, 14, "#ffd94d");
      if (exitIsOpen(level)) {
        setMessage(run, "All sun keys found — the exit door is open!");
        if (sounds) sounds.door();
      } else {
        setMessage(run, `Sun key ${level.keysHeld} of ${level.keys.length} — +${SCORE_PER_KEY}`);
        if (sounds) sounds.key();
      }
    }
  }
  for (const tool of level.tools) {
    if (!tool.taken && tool.x === px && tool.y === py) {
      tool.taken = true;
      run.score += SCORE_PER_TOOL;
      if (tool.kind === "hammer") level.heldTools.hammer += 2;
      else level.heldTools[tool.kind] = true;
      spawnParticles(level, px, py, 12, "#7be0d3");
      setMessage(run, `${TOOL_INFO[tool.kind].label} picked up: ${TOOL_INFO[tool.kind].blurb}`);
      if (sounds) sounds.tool();
      revealAround(level, px, py);
    }
  }
  if (px === level.exit.x && py === level.exit.y) {
    if (exitIsOpen(level)) {
      finishLevel(run, sounds);
    } else {
      setMessage(run, `The exit is locked — ${level.keys.length - level.keysHeld} sun key(s) still hidden.`);
    }
  }
}

/** Score the level, then move on or win the run. */
function finishLevel(run, sounds) {
  const level = run.level;
  if (level.finished) return;
  level.finished = true;
  const timeBonus = Math.floor(level.timeLeft) * SCORE_PER_SECOND_LEFT;
  run.score += SCORE_PER_LEVEL + timeBonus;
  spawnParticles(level, level.exit.x, level.exit.y, 30, "#ffe9a3");
  run.finalStats = {
    score: run.score,
    steps: run.totalSteps,
    keys: run.totalKeys,
    seconds: Math.floor(run.elapsedSeconds),
    levelReached: run.levelIndex + 1,
    timeBonus,
  };
  if (run.levelIndex >= LEVEL_PLAN.length - 1) {
    run.mode = "victory";
    if (sounds) sounds.victory();
  } else {
    run.mode = "levelclear";
    if (sounds) sounds.clear();
  }
}

/** Advance to the next level after the level-clear panel. */
export function nextLevel(run, sounds) {
  run.levelIndex++;
  run.level = buildLevel(run, run.levelIndex);
  run.mode = "playing";
  setMessage(run, `Level ${run.levelIndex + 1}: a bigger maze, ${run.level.keys.length} sun keys.`);
  if (sounds) sounds.door();
}

/** End the run: out of hearts or out of time. */
function endRun(run, reason, sounds) {
  run.mode = "gameover";
  run.endReason = reason;
  run.finalStats = {
    score: run.score,
    steps: run.totalSteps,
    keys: run.totalKeys,
    seconds: Math.floor(run.elapsedSeconds),
    levelReached: run.levelIndex + 1,
    timeBonus: 0,
  };
  if (sounds) sounds.gameover();
}

/** Enemy contact: lose a heart, brief invulnerability, knock the path away. */
function hurtPlayer(run, sounds) {
  const level = run.level;
  if (level.invulnerableTimer > 0) return;
  run.hearts--;
  level.invulnerableTimer = 1.6;
  level.pathQueue = [];
  spawnParticles(level, level.player.x, level.player.y, 12, "#ff7a6b");
  if (sounds) sounds.hurt();
  if (run.hearts <= 0) {
    endRun(run, "The wisps caught you — no hearts left.", sounds);
  } else {
    setMessage(run, `Caught! ${run.hearts} heart(s) left.`);
  }
}

/** Wisps re-path toward the player and step along the shortest route. */
function updateWisps(run, dt) {
  const level = run.level;
  for (const wisp of level.wisps) {
    wisp.phase += dt * 3;
    const arrived = advanceWalker(wisp.walker, dt, WISP_STEP_SECONDS);
    if (!arrived && wisp.walker.progress < 1) continue;
    wisp.repathTimer -= dt;
    if (wisp.path.length === 0 || wisp.repathTimer <= 0) {
      wisp.path = bfsPath(
        level.maze, wisp.walker.x, wisp.walker.y, level.player.x, level.player.y,
      ) || [];
      wisp.repathTimer = 0.45;
    }
    const next = wisp.path.shift();
    if (next) beginStep(wisp.walker, next.x, next.y);
  }
}

/** Sentries walk their fixed patrol routes back and forth. */
function updateSentries(level, dt) {
  for (const sentry of level.sentries) {
    sentry.phase += dt * 2;
    const arrived = advanceWalker(sentry.walker, dt, SENTRY_STEP_SECONDS);
    if (!arrived && sentry.walker.progress < 1) continue;
    if (sentry.route.length < 2) continue;
    let nextIndex = sentry.routeIndex + sentry.routeDirection;
    if (nextIndex >= sentry.route.length || nextIndex < 0) {
      sentry.routeDirection *= -1;
      nextIndex = sentry.routeIndex + sentry.routeDirection;
    }
    const target = sentry.route[nextIndex];
    const dx = target.x - sentry.walker.x;
    const dy = target.y - sentry.walker.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      sentry.routeIndex = nextIndex;
      beginStep(sentry.walker, target.x, target.y);
    } else {
      sentry.routeIndex = 0;
      const home = sentry.route[0];
      sentry.walker.x = home.x;
      sentry.walker.y = home.y;
      sentry.walker.px = home.x;
      sentry.walker.py = home.y;
      sentry.walker.progress = 1;
    }
  }
}

/** Touch check between the player and every enemy. */
function checkEnemyTouch(run, sounds) {
  const level = run.level;
  const enemies = [
    ...level.wisps.map((w) => w.walker),
    ...level.sentries.map((s) => s.walker),
  ];
  for (const enemy of enemies) {
    const dx = enemy.px - level.player.px;
    const dy = enemy.py - level.player.py;
    if (dx * dx + dy * dy < 0.42 * 0.42) {
      hurtPlayer(run, sounds);
      return;
    }
  }
}

/**
 * Advance the whole run by dt seconds. `held` is the set of movement keys
 * currently down; keyboard steering cancels any queued click path.
 */
export function updateRun(run, dt, held, sounds) {
  if (run.messageTimer > 0) run.messageTimer -= dt;
  if (run.mode !== "playing" || !run.level) return;
  const level = run.level;
  run.elapsedSeconds += dt;
  level.timeLeft -= dt;
  if (level.invulnerableTimer > 0) level.invulnerableTimer -= dt;
  for (const broken of level.brokenWalls) broken.age += dt;
  level.particles = level.particles.filter((p) => {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
    return p.age < p.life;
  });

  const wholeSecond = Math.ceil(level.timeLeft);
  if (wholeSecond <= 10 && wholeSecond > 0 && wholeSecond !== run.lastTickSecond) {
    run.lastTickSecond = wholeSecond;
    if (sounds) sounds.tick();
  }
  if (level.timeLeft <= 0) {
    level.timeLeft = 0;
    endRun(run, "TIME UP — the lantern guttered out.", sounds);
    return;
  }

  const arrived = advanceWalker(level.player, dt, playerStepSeconds(level));
  if (arrived) {
    revealAround(level, level.player.x, level.player.y);
    collectAtPlayer(run, sounds);
    if (run.mode !== "playing") return;
  }
  if (level.player.progress >= 1) {
    let stepped = false;
    if (held && held.size > 0) {
      level.pathQueue = [];
      for (const key of held) {
        const dir = KEY_DIRECTIONS[key];
        if (dir && tryPlayerStep(run, dir.dx, dir.dy, sounds)) {
          stepped = true;
          break;
        }
      }
    }
    if (!stepped && level.pathQueue.length > 0) {
      const next = level.pathQueue[0];
      const dx = next.x - level.player.x;
      const dy = next.y - level.player.y;
      if (Math.abs(dx) + Math.abs(dy) === 1 && tryPlayerStep(run, dx, dy, sounds)) {
        level.pathQueue.shift();
      } else {
        level.pathQueue = [];
      }
    }
  }

  updateWisps(run, dt);
  updateSentries(level, dt);
  checkEnemyTouch(run, sounds);
}

export const KEY_DIRECTIONS = {
  arrowup: { dx: 0, dy: -1 },
  w: { dx: 0, dy: -1 },
  arrowdown: { dx: 0, dy: 1 },
  s: { dx: 0, dy: 1 },
  arrowleft: { dx: -1, dy: 0 },
  a: { dx: -1, dy: 0 },
  arrowright: { dx: 1, dy: 0 },
  d: { dx: 1, dy: 0 },
};

/**
 * Autopilot used by screenshot staging and headless playtests: walk the
 * real BFS route to the nearest key, then to the exit, one cell at a time
 * through the same step/collect rules a player uses. `maxSteps` caps the
 * walk; `stopWhen` may end it early (for example once two keys are held).
 * Returns the number of steps actually taken.
 */
export function autopilotWalk(run, maxSteps, stopWhen = null) {
  const level = run.level;
  let taken = 0;
  while (taken < maxSteps && run.mode === "playing") {
    if (stopWhen && stopWhen(run)) break;
    const target = autopilotTarget(level);
    if (!target) break;
    const path = bfsPath(level.maze, level.player.x, level.player.y, target.x, target.y);
    if (!path || path.length === 0) {
      collectAtPlayer(run, null);
      break;
    }
    const next = path[0];
    level.player.progress = 1;
    const ok = tryPlayerStep(run, next.x - level.player.x, next.y - level.player.y, null);
    if (!ok) break;
    level.player.progress = 1;
    level.player.x = level.player.toX;
    level.player.y = level.player.toY;
    level.player.px = level.player.x;
    level.player.py = level.player.y;
    taken++;
    revealAround(level, level.player.x, level.player.y);
    collectAtPlayer(run, null);
  }
  return taken;
}

/** Autopilot goal: nearest remaining key, else the exit. */
function autopilotTarget(level) {
  const dist = bfsDistances(level.maze, level.player.x, level.player.y);
  let best = null;
  let bestD = Infinity;
  for (const key of level.keys) {
    if (key.taken) continue;
    const d = dist[cellIndex(level.maze.width, key.x, key.y)];
    if (d >= 0 && d < bestD) {
      bestD = d;
      best = key;
    }
  }
  if (best) return { x: best.x, y: best.y };
  return { x: level.exit.x, y: level.exit.y };
}

/**
 * Wander toward unexplored cells so screenshot staging can fill the
 * minimap honestly, by walking real corridors. Returns steps taken.
 */
export function autopilotExplore(run, maxSteps, targetFraction) {
  const level = run.level;
  let taken = 0;
  while (taken < maxSteps && exploredFraction(level) < targetFraction) {
    const target = nearestUnexplored(level);
    if (!target) break;
    const path = bfsPath(level.maze, level.player.x, level.player.y, target.x, target.y);
    if (!path || path.length === 0) break;
    for (const cell of path) {
      if (taken >= maxSteps || exploredFraction(level) >= targetFraction) break;
      level.player.progress = 1;
      if (!tryPlayerStep(run, cell.x - level.player.x, cell.y - level.player.y, null)) break;
      level.player.progress = 1;
      level.player.x = level.player.toX;
      level.player.y = level.player.toY;
      level.player.px = level.player.x;
      level.player.py = level.player.y;
      taken++;
      revealAround(level, level.player.x, level.player.y);
      collectAtPlayer(run, null);
      if (run.mode !== "playing") return taken;
    }
  }
  return taken;
}

/** Closest unexplored reachable cell to the player. */
function nearestUnexplored(level) {
  const dist = bfsDistances(level.maze, level.player.x, level.player.y);
  let best = null;
  let bestD = Infinity;
  for (let y = 0; y < level.maze.height; y++) {
    for (let x = 0; x < level.maze.width; x++) {
      const idx = cellIndex(level.maze.width, x, y);
      if (!level.explored[idx] && dist[idx] >= 0 && dist[idx] < bestD) {
        bestD = dist[idx];
        best = { x, y };
      }
    }
  }
  return best;
}

/** Place a wisp a few cells from the player for a lively screenshot. */
export function stageWispNearPlayer(level, cellsAway = 3) {
  if (level.wisps.length === 0) return;
  const dist = bfsDistances(level.maze, level.player.x, level.player.y);
  let best = null;
  let bestGap = Infinity;
  for (let y = 0; y < level.maze.height; y++) {
    for (let x = 0; x < level.maze.width; x++) {
      const d = dist[cellIndex(level.maze.width, x, y)];
      if (d < 2) continue;
      const gap = Math.abs(d - cellsAway);
      if (gap < bestGap) {
        bestGap = gap;
        best = { x, y };
      }
    }
  }
  if (!best) return;
  const wisp = level.wisps[0];
  wisp.walker = makeWalker(best.x, best.y);
  wisp.path = bfsPath(level.maze, best.x, best.y, level.player.x, level.player.y) || [];
  revealAround(level, best.x, best.y);
}

/** Give the player every tool (screenshot staging for the tools frame). */
export function grantAllTools(level) {
  level.heldTools.torch = true;
  level.heldTools.compass = true;
  level.heldTools.boots = true;
  level.heldTools.hammer = Math.max(level.heldTools.hammer, 2);
  for (const tool of level.tools) tool.taken = true;
  revealAround(level, level.player.x, level.player.y);
}
