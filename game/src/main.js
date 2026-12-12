// main.js — Lantern Labyrinth entry point: canvas, input and the game loop.
// Keyboard (WASD / arrows) steers directly; clicking a corridor pathfinds
// there with BFS and walks the route. Shot query modes stage screenshots.

import { createSoundBank } from "./audio.js";
import {
  KEY_DIRECTIONS,
  createRun,
  nextLevel,
  queuePathTo,
  startRun,
  updateRun,
  useHammer,
} from "./game.js";
import { seedFromQuery, shotFromQuery } from "./rng.js";
import { VIEW, cellFromPoint, drawGame } from "./render.js";
import { describeStagedScene, stageShot } from "./shots.js";

const canvas = document.getElementById("game");
const statusLine = document.getElementById("status");
const ctx = canvas.getContext("2d");

const run = createRun(seedFromQuery(window.location.search));
const sounds = createSoundBank();
const heldKeys = new Set();
let lastFrameMs = performance.now();
let announcedMode = "";

/** Announce mode changes to the screen-reader status line. */
function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

/** Start a fresh run and say so. */
function beginRun() {
  sounds.unlock();
  startRun(run, sounds);
  announce("Run started. Find the sun keys, then reach the glowing exit before time runs out.");
}

/** Handle one key press: steering, hammer, pause, mute, restart, start. */
function onKeyDown(event) {
  const key = event.key.toLowerCase();
  if (KEY_DIRECTIONS[key]) {
    heldKeys.add(key);
    event.preventDefault();
    return;
  }
  if (key === "enter" || key === " ") {
    if (run.mode === "title") beginRun();
    else if (run.mode === "levelclear") nextLevel(run, sounds);
    else if (run.mode === "victory" || run.mode === "gameover") beginRun();
    event.preventDefault();
    return;
  }
  if (key === "h") {
    if (run.mode === "playing") useHammer(run, sounds);
    return;
  }
  if (key === "p" || key === "escape") {
    if (run.mode === "playing") {
      run.mode = "paused";
      announce("Paused.");
    } else if (run.mode === "paused") {
      run.mode = "playing";
      announce("Resumed.");
    }
    return;
  }
  if (key === "m") {
    const muted = sounds.toggleMute();
    announce(muted ? "Sound muted." : "Sound on.");
    return;
  }
  if (key === "r") {
    beginRun();
  }
}

/** Release a steering key. */
function onKeyUp(event) {
  heldKeys.delete(event.key.toLowerCase());
}

/** Convert a mouse or touch point to canvas coordinates. */
function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = VIEW.width / rect.width;
  const scaleY = VIEW.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

/** True when a point falls inside a rectangle. */
function insideRect(point, x, y, w, h) {
  return point.x >= x && point.x <= x + w && point.y >= y && point.y <= y + h;
}

/**
 * Click handling: panel buttons first, then click-to-walk on the maze.
 * The walk uses the same BFS the wisps use, so routes are always legal.
 */
function onPointerDown(event) {
  sounds.unlock();
  const point = canvasPoint(event);
  if (run.mode === "title") {
    if (insideRect(point, VIEW.width / 2 - 130, 548, 260, 56)) beginRun();
    return;
  }
  if (run.mode === "levelclear") {
    if (insideRect(point, VIEW.width / 2 - 140, 462, 280, 54)) nextLevel(run, sounds);
    return;
  }
  if (run.mode === "victory" || run.mode === "gameover") {
    if (insideRect(point, VIEW.width / 2 - 140, 500, 280, 54)) beginRun();
    return;
  }
  if (run.mode !== "playing" || !run.level) return;
  const cell = cellFromPoint(run.level, point.x, point.y);
  if (!cell) return;
  const queued = queuePathTo(run.level, cell.x, cell.y);
  if (queued) {
    announce(`Walking to column ${cell.x + 1}, row ${cell.y + 1}.`);
  } else {
    announce("No open route to that corridor from here.");
  }
}

/** Watch for mode changes worth announcing (level clear, victory, over). */
function watchModeChanges() {
  if (run.mode === announcedMode) return;
  announcedMode = run.mode;
  if (run.mode === "levelclear") {
    announce(`Level ${run.levelIndex + 1} clear. Score ${run.score}. Press Enter for the next level.`);
  } else if (run.mode === "victory") {
    announce(`Victory! Final score ${run.score} in ${run.totalSteps} steps.`);
  } else if (run.mode === "gameover") {
    announce(`Game over. ${run.endReason} Final score ${run.score}.`);
  }
}

/** One animation frame: advance the run, then draw it. */
function frame(nowMs) {
  const dt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  // Staged screenshots stay frozen so the frame is exactly the staged scene.
  if (!window.__lanternShot) updateRun(run, dt, heldKeys, sounds);
  watchModeChanges();
  drawGame(ctx, run, nowMs);
  requestAnimationFrame(frame);
}

/**
 * Screenshot staging: ?shot=cover|tools|victory|timeup&seed=N builds the
 * scene through the real rules, freezes it, and exposes a small summary
 * on window for headless checks. Normal play never takes this path.
 */
function stageScreenshotIfRequested() {
  const shot = shotFromQuery(window.location.search);
  if (!shot) return false;
  const staged = stageShot(run, shot);
  window.__lanternShot = { shot, staged, scene: describeStagedScene(run) };
  drawGame(ctx, run, 1200);
  return true;
}

/** Wire up input and start either staged screenshots or normal play. */
function boot() {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("blur", () => heldKeys.clear());

  const staged = stageScreenshotIfRequested();
  if (!staged) {
    run.level = null;
    startRun(run, null);
    run.mode = "title";
    announce("Lantern Labyrinth. Press Enter or click Start to begin.");
  }
  requestAnimationFrame(frame);
}

boot();
