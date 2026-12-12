// render.js — drawing Lantern Labyrinth on a 1280x800 canvas.
// Layout: a top HUD bar (level, timer, steps, score, hearts), the maze on
// the left lit by the lantern, a right panel whose minimap fills in as the
// player explores, and a controls bar that is always on screen.

import { compassTarget, exitIsOpen, exploredFraction, lanternRadius } from "./game.js";
import { WALL_EAST, WALL_NORTH, WALL_SOUTH, WALL_WEST, cellIndex } from "./maze.js";

export const VIEW = {
  width: 1280,
  height: 800,
  mazeX: 24,
  mazeY: 96,
  mazeW: 832,
  mazeH: 600,
  panelX: 880,
  panelW: 376,
  topH: 80,
  controlsY: 714,
};

const COLOURS = {
  bg: "#06222b",
  panel: "#0a2e3a",
  panelEdge: "#155e6b",
  floorSeen: "#175263",
  floorNear: "#1d6a7d",
  floorDark: "#0a2b36",
  wall: "#e8b34b",
  wallDark: "#8a5f1d",
  wallFaint: "#27586a",
  ink: "#fff6dd",
  muted: "#b9d6dc",
  gold: "#ffd94d",
  exit: "#ffcf3f",
  exitLocked: "#c97b3f",
  player: "#ffe9a3",
  wisp: "#b388ff",
  sentry: "#ff7a6b",
  heart: "#ff6b81",
  good: "#7be0a3",
};

/** Cell size and origin for the current maze inside the maze box. */
export function mazeLayout(level) {
  const cell = Math.floor(
    Math.min(VIEW.mazeW / level.maze.width, VIEW.mazeH / level.maze.height),
  );
  const w = cell * level.maze.width;
  const h = cell * level.maze.height;
  return {
    cell,
    ox: VIEW.mazeX + Math.floor((VIEW.mazeW - w) / 2),
    oy: VIEW.mazeY + Math.floor((VIEW.mazeH - h) / 2),
    w,
    h,
  };
}

/** Convert a canvas point to a maze cell, or null outside the maze. */
export function cellFromPoint(level, px, py) {
  const layout = mazeLayout(level);
  const x = Math.floor((px - layout.ox) / layout.cell);
  const y = Math.floor((py - layout.oy) / layout.cell);
  if (x < 0 || y < 0 || x >= level.maze.width || y >= level.maze.height) return null;
  return { x, y };
}

/** Draw the whole frame for the current run state. */
export function drawGame(ctx, run, timeMs) {
  ctx.fillStyle = COLOURS.bg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawTopBar(ctx, run);
  if (run.level) {
    drawMaze(ctx, run, timeMs);
    drawSidePanel(ctx, run, timeMs);
  }
  drawControlsBar(ctx, run);
  if (run.mode === "title") drawTitleScreen(ctx, run, timeMs);
  if (run.mode === "paused") drawPausedPanel(ctx);
  if (run.mode === "levelclear") drawLevelClearPanel(ctx, run);
  if (run.mode === "victory") drawVictoryPanel(ctx, run);
  if (run.mode === "gameover") drawGameOverPanel(ctx, run);
}

/** Top HUD: game name, level, countdown timer, steps, score and hearts. */
function drawTopBar(ctx, run) {
  ctx.fillStyle = COLOURS.panel;
  roundRect(ctx, 12, 10, VIEW.width - 24, VIEW.topH - 14, 14);
  ctx.fill();
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.gold;
  ctx.font = "800 30px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Lantern Labyrinth", 28, 43);

  const level = run.level;
  const timer = level ? Math.max(0, Math.ceil(level.timeLeft)) : 0;
  const steps = level ? level.steps : 0;
  drawHudStat(ctx, 330, "LEVEL", `${run.levelIndex + 1} / 5`);
  drawHudStat(ctx, 470, "TIMER", formatTime(timer), timer <= 10 && run.mode === "playing");
  drawHudStat(ctx, 620, "STEPS", String(steps));
  drawHudStat(ctx, 750, "SCORE", String(run.score));
  drawHearts(ctx, 1010, 43, run.hearts);
  drawKeyCount(ctx, 1150, 43, level);
}

/** One labelled HUD number, large enough to read in a thumbnail. */
function drawHudStat(ctx, x, label, value, alarm = false) {
  ctx.textAlign = "left";
  ctx.fillStyle = COLOURS.muted;
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.fillText(label, x, 28);
  ctx.fillStyle = alarm ? COLOURS.sentry : COLOURS.ink;
  ctx.font = "800 30px system-ui, sans-serif";
  ctx.fillText(value, x, 54);
}

/** Three heart slots; lost hearts stay as dark outlines. */
function drawHearts(ctx, x, y, hearts) {
  ctx.textAlign = "left";
  ctx.fillStyle = COLOURS.muted;
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.fillText("HEARTS", x, 28);
  for (let i = 0; i < 3; i++) {
    drawHeart(ctx, x + 14 + i * 34, y + 8, 13, i < hearts);
  }
}

/** A small heart shape centred on (x, y). */
function drawHeart(ctx, x, y, size, filled) {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.75);
  ctx.bezierCurveTo(x - size * 1.15, y - size * 0.1, x - size * 0.55, y - size * 0.95, x, y - size * 0.35);
  ctx.bezierCurveTo(x + size * 0.55, y - size * 0.95, x + size * 1.15, y - size * 0.1, x, y + size * 0.75);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = COLOURS.heart;
    ctx.fill();
  } else {
    ctx.strokeStyle = "#5b7d88";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** Sun keys held out of the level total, drawn as little suns. */
function drawKeyCount(ctx, x, y, level) {
  ctx.textAlign = "left";
  ctx.fillStyle = COLOURS.muted;
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.fillText("SUN KEYS", x, 28);
  if (!level) return;
  for (let i = 0; i < level.keys.length; i++) {
    drawSunKey(ctx, x + 13 + i * 30, y + 9, 10, i < level.keysHeld ? 1 : 0.28);
  }
}

/** A sun key: golden disc with rays and a key stem. */
function drawSunKey(ctx, x, y, radius, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = Math.max(2, radius * 0.28);
  ctx.lineCap = "round";
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * radius * 0.95, y + Math.sin(a) * radius * 0.95);
    ctx.lineTo(x + Math.cos(a) * radius * 1.45, y + Math.sin(a) * radius * 1.45);
    ctx.stroke();
  }
  ctx.fillStyle = COLOURS.gold;
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a5f1d";
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The maze itself: floors, fog, rounded walls, items, enemies, player. */
function drawMaze(ctx, run, timeMs) {
  const level = run.level;
  const layout = mazeLayout(level);
  const { cell, ox, oy } = layout;

  ctx.fillStyle = "#04161d";
  roundRect(ctx, VIEW.mazeX - 6, VIEW.mazeY - 6, VIEW.mazeW + 12, VIEW.mazeH + 12, 16);
  ctx.fill();
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  drawMazeFloors(ctx, level, layout);
  drawBrokenWallMarks(ctx, level, layout);
  drawMazeItems(ctx, level, layout, timeMs);
  drawExitDoor(ctx, level, layout, timeMs);
  drawEnemies(ctx, level, layout, timeMs);
  drawPlayer(ctx, run, layout, timeMs);
  drawMazeWalls(ctx, level, layout);
  drawLanternGlow(ctx, level, layout);
  drawCompassArrow(ctx, level, layout);
  drawParticles(ctx, level, layout);
  drawPathPreview(ctx, level, layout);
}

/** Floor tiles: bright where explored, dim in fog, warmer near the lantern. */
function drawMazeFloors(ctx, level, layout) {
  const { cell, ox, oy } = layout;
  const radius = lanternRadius(level);
  for (let y = 0; y < level.maze.height; y++) {
    for (let x = 0; x < level.maze.width; x++) {
      const idx = cellIndex(level.maze.width, x, y);
      const seen = level.explored[idx] === 1;
      const dx = x - level.player.px;
      const dy = y - level.player.py;
      const near = dx * dx + dy * dy <= radius * radius;
      ctx.fillStyle = near ? COLOURS.floorNear : seen ? COLOURS.floorSeen : COLOURS.floorDark;
      ctx.fillRect(ox + x * cell + 1, oy + y * cell + 1, cell - 2, cell - 2);
    }
  }
  const startX = ox + level.start.x * cell + cell / 2;
  const startY = oy + level.start.y * cell + cell / 2;
  ctx.fillStyle = COLOURS.muted;
  ctx.font = `700 ${Math.max(9, cell * 0.34)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("START", Math.max(startX, ox + cell * 0.72), startY);
}

/** Rubble marks where the hammer broke through. */
function drawBrokenWallMarks(ctx, level, layout) {
  const { cell, ox, oy } = layout;
  for (const broken of level.brokenWalls) {
    const cx = ox + (broken.x + broken.dx * 0.5 + 0.5) * cell;
    const cy = oy + (broken.y + broken.dy * 0.5 + 0.5) * cell;
    ctx.fillStyle = "#f4c95d";
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.arc(cx + i * cell * 0.16, cy + (i % 2) * cell * 0.12, cell * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Sun keys and tool pickups lying in the corridors. */
function drawMazeItems(ctx, level, layout, timeMs) {
  const { cell, ox, oy } = layout;
  const bob = Math.sin(timeMs / 280) * cell * 0.05;
  for (const key of level.keys) {
    if (key.taken) continue;
    const cx = ox + key.x * cell + cell / 2;
    const cy = oy + key.y * cell + cell / 2 + bob;
    glowDisc(ctx, cx, cy, cell * 0.52, "rgba(255, 217, 77, 0.35)");
    drawSunKey(ctx, cx, cy, cell * 0.26);
  }
  for (const tool of level.tools) {
    if (tool.taken) continue;
    const cx = ox + tool.x * cell + cell / 2;
    const cy = oy + tool.y * cell + cell / 2 - bob;
    glowDisc(ctx, cx, cy, cell * 0.5, "rgba(123, 224, 211, 0.3)");
    drawToolIcon(ctx, tool.kind, cx, cy, cell * 0.34);
  }
}

/** One tool glyph: torch flame, compass rose, hammer or boot. */
export function drawToolIcon(ctx, kind, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  if (kind === "torch") {
    ctx.fillStyle = "#8a5f1d";
    ctx.fillRect(-size * 0.16, size * 0.05, size * 0.32, size * 0.75);
    ctx.fillStyle = "#ffb03a";
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.95);
    ctx.quadraticCurveTo(size * 0.55, -size * 0.2, size * 0.3, size * 0.08);
    ctx.quadraticCurveTo(0, size * 0.3, -size * 0.3, size * 0.08);
    ctx.quadraticCurveTo(-size * 0.55, -size * 0.2, 0, -size * 0.95);
    ctx.fill();
    ctx.fillStyle = "#ffe9a3";
    ctx.beginPath();
    ctx.arc(0, -size * 0.12, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "compass") {
    ctx.strokeStyle = "#7be0d3";
    ctx.lineWidth = size * 0.14;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ff6b81";
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.62);
    ctx.lineTo(size * 0.2, 0);
    ctx.lineTo(-size * 0.2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff6dd";
    ctx.beginPath();
    ctx.moveTo(0, size * 0.62);
    ctx.lineTo(size * 0.2, 0);
    ctx.lineTo(-size * 0.2, 0);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "hammer") {
    ctx.rotate(-0.6);
    ctx.fillStyle = "#c98d4b";
    ctx.fillRect(-size * 0.12, -size * 0.1, size * 0.24, size * 0.85);
    ctx.fillStyle = "#d7dee6";
    roundRect(ctx, -size * 0.62, -size * 0.55, size * 1.24, size * 0.42, size * 0.1);
    ctx.fill();
  } else {
    ctx.fillStyle = "#7be0a3";
    ctx.beginPath();
    ctx.moveTo(-size * 0.25, -size * 0.8);
    ctx.lineTo(size * 0.3, -size * 0.8);
    ctx.lineTo(size * 0.3, size * 0.25);
    ctx.lineTo(size * 0.75, size * 0.55);
    ctx.lineTo(size * 0.75, size * 0.8);
    ctx.lineTo(-size * 0.25, size * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** The exit: a glowing door, chained until every sun key is held. */
function drawExitDoor(ctx, level, layout, timeMs) {
  const { cell, ox, oy } = layout;
  const cx = ox + level.exit.x * cell + cell / 2;
  const cy = oy + level.exit.y * cell + cell / 2;
  const open = exitIsOpen(level);
  const pulse = 0.5 + 0.5 * Math.sin(timeMs / 240);
  glowDisc(ctx, cx, cy, cell * (0.75 + pulse * 0.18), open ? "rgba(255, 207, 63, 0.5)" : "rgba(201, 123, 63, 0.35)");
  ctx.fillStyle = open ? COLOURS.exit : COLOURS.exitLocked;
  roundRect(ctx, cx - cell * 0.34, cy - cell * 0.42, cell * 0.68, cell * 0.84, cell * 0.3);
  ctx.fill();
  ctx.fillStyle = open ? "#7a4d00" : "#4d2c10";
  roundRect(ctx, cx - cell * 0.2, cy - cell * 0.28, cell * 0.4, cell * 0.56, cell * 0.18);
  ctx.fill();
  ctx.fillStyle = "#fff6dd";
  ctx.beginPath();
  ctx.arc(cx + cell * 0.12, cy, cell * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `800 ${Math.max(10, cell * 0.36)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = open ? COLOURS.gold : "#ffb03a";
  const labelY = level.exit.y === 0 ? cy + cell * 0.68 : cy - cell * 0.62;
  ctx.fillText("EXIT", cx, labelY);
  if (!open) {
    ctx.strokeStyle = "#d7dee6";
    ctx.lineWidth = Math.max(2, cell * 0.09);
    ctx.beginPath();
    ctx.moveTo(cx - cell * 0.3, cy + cell * 0.18);
    ctx.lineTo(cx + cell * 0.3, cy - cell * 0.18);
    ctx.stroke();
  }
}

/** Wisps (hunting ghosts) and sentries (patrolling diamonds). */
function drawEnemies(ctx, level, layout, timeMs) {
  const { cell, ox, oy } = layout;
  for (const wisp of level.wisps) {
    const cx = ox + wisp.walker.px * cell + cell / 2;
    const cy = oy + wisp.walker.py * cell + cell / 2 + Math.sin(wisp.phase) * cell * 0.06;
    glowDisc(ctx, cx, cy, cell * 0.5, "rgba(179, 136, 255, 0.35)");
    ctx.fillStyle = COLOURS.wisp;
    ctx.beginPath();
    ctx.arc(cx, cy - cell * 0.08, cell * 0.3, Math.PI, 0);
    ctx.lineTo(cx + cell * 0.3, cy + cell * 0.28);
    ctx.lineTo(cx + cell * 0.15, cy + cell * 0.16);
    ctx.lineTo(cx, cy + cell * 0.28);
    ctx.lineTo(cx - cell * 0.15, cy + cell * 0.16);
    ctx.lineTo(cx - cell * 0.3, cy + cell * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#2a1454";
    ctx.beginPath();
    ctx.arc(cx - cell * 0.11, cy - cell * 0.1, cell * 0.055, 0, Math.PI * 2);
    ctx.arc(cx + cell * 0.11, cy - cell * 0.1, cell * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const sentry of level.sentries) {
    const cx = ox + sentry.walker.px * cell + cell / 2;
    const cy = oy + sentry.walker.py * cell + cell / 2;
    glowDisc(ctx, cx, cy, cell * 0.48, "rgba(255, 122, 107, 0.32)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.sin(sentry.phase) * 0.15);
    ctx.fillStyle = COLOURS.sentry;
    ctx.beginPath();
    ctx.moveTo(0, -cell * 0.34);
    ctx.lineTo(cell * 0.26, 0);
    ctx.lineTo(0, cell * 0.34);
    ctx.lineTo(-cell * 0.26, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff6dd";
    ctx.beginPath();
    ctx.arc(0, 0, cell * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** The lantern keeper: warm body, bright lantern, blink while invulnerable. */
function drawPlayer(ctx, run, layout, timeMs) {
  const level = run.level;
  const { cell, ox, oy } = layout;
  const cx = ox + level.player.px * cell + cell / 2;
  const cy = oy + level.player.py * cell + cell / 2;
  if (level.invulnerableTimer > 0 && Math.floor(timeMs / 110) % 2 === 0) {
    ctx.globalAlpha = 0.45;
  }
  glowDisc(ctx, cx, cy, cell * 0.72, "rgba(255, 233, 163, 0.4)");
  ctx.fillStyle = "#2e8f86";
  ctx.beginPath();
  ctx.arc(cx, cy + cell * 0.08, cell * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffdfb0";
  ctx.beginPath();
  ctx.arc(cx, cy - cell * 0.12, cell * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#173f4d";
  ctx.beginPath();
  ctx.arc(cx - cell * 0.07, cy - cell * 0.14, cell * 0.035, 0, Math.PI * 2);
  ctx.arc(cx + cell * 0.07, cy - cell * 0.14, cell * 0.035, 0, Math.PI * 2);
  ctx.fill();
  const lx = cx + level.facing.dx * cell * 0.34;
  const ly = cy + level.facing.dy * cell * 0.34 + cell * 0.1;
  ctx.fillStyle = "#8a5f1d";
  roundRect(ctx, lx - cell * 0.11, ly - cell * 0.14, cell * 0.22, cell * 0.28, cell * 0.05);
  ctx.fill();
  ctx.fillStyle = COLOURS.gold;
  ctx.beginPath();
  ctx.arc(lx, ly, cell * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Rounded golden walls; fogged walls stay faint so the maze still reads. */
function drawMazeWalls(ctx, level, layout) {
  const { cell, ox, oy } = layout;
  ctx.lineCap = "round";
  for (let y = 0; y < level.maze.height; y++) {
    for (let x = 0; x < level.maze.width; x++) {
      const walls = level.maze.walls[cellIndex(level.maze.width, x, y)];
      const seen = level.explored[cellIndex(level.maze.width, x, y)] === 1;
      ctx.strokeStyle = seen ? COLOURS.wall : COLOURS.wallFaint;
      ctx.lineWidth = seen ? Math.max(3, cell * 0.16) : Math.max(2, cell * 0.1);
      const x0 = ox + x * cell;
      const y0 = oy + y * cell;
      const x1 = x0 + cell;
      const y1 = y0 + cell;
      if (walls & WALL_NORTH) line(ctx, x0, y0, x1, y0);
      if (walls & WALL_WEST) line(ctx, x0, y0, x0, y1);
      if (x === level.maze.width - 1 && (walls & WALL_EAST)) line(ctx, x1, y0, x1, y1);
      if (y === level.maze.height - 1 && (walls & WALL_SOUTH)) line(ctx, x0, y1, x1, y1);
    }
  }
}

/** Soft radial lantern light over the maze, stronger with the torch. */
function drawLanternGlow(ctx, level, layout) {
  const { cell, ox, oy } = layout;
  const cx = ox + level.player.px * cell + cell / 2;
  const cy = oy + level.player.py * cell + cell / 2;
  const radius = lanternRadius(level) * cell * 1.25;
  const gradient = ctx.createRadialGradient(cx, cy, cell * 0.4, cx, cy, radius);
  gradient.addColorStop(0, "rgba(255, 220, 130, 0.20)");
  gradient.addColorStop(0.55, "rgba(255, 200, 90, 0.08)");
  gradient.addColorStop(1, "rgba(255, 200, 90, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

/** Compass arrow orbiting the player toward its current target. */
function drawCompassArrow(ctx, level, layout) {
  const target = compassTarget(level);
  if (!target) return;
  const { cell, ox, oy } = layout;
  const cx = ox + level.player.px * cell + cell / 2;
  const cy = oy + level.player.py * cell + cell / 2;
  const angle = Math.atan2(target.y - level.player.py, target.x - level.player.px);
  const ax = cx + Math.cos(angle) * cell * 0.85;
  const ay = cy + Math.sin(angle) * cell * 0.85;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = target.kind === "exit" ? COLOURS.gold : "#7be0d3";
  ctx.beginPath();
  ctx.moveTo(cell * 0.3, 0);
  ctx.lineTo(-cell * 0.18, -cell * 0.16);
  ctx.lineTo(-cell * 0.18, cell * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Fading sparks from pickups, hammer breaks and hits. */
function drawParticles(ctx, level, layout) {
  const { cell, ox, oy } = layout;
  for (const p of level.particles) {
    const alpha = Math.max(0, 1 - p.age / p.life);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(ox + (p.x + 0.5) * cell, oy + (p.y + 0.5) * cell, cell * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Dotted preview of the queued click-to-walk route. */
function drawPathPreview(ctx, level, layout) {
  if (level.pathQueue.length === 0) return;
  const { cell, ox, oy } = layout;
  ctx.fillStyle = "rgba(255, 246, 221, 0.75)";
  for (const step of level.pathQueue) {
    ctx.beginPath();
    ctx.arc(ox + step.x * cell + cell / 2, oy + step.y * cell + cell / 2, cell * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Right panel: minimap, run stats, held tools and the current message. */
function drawSidePanel(ctx, run, timeMs) {
  const level = run.level;
  ctx.fillStyle = COLOURS.panel;
  roundRect(ctx, VIEW.panelX, VIEW.mazeY - 6, VIEW.panelW, VIEW.mazeH + 12, 16);
  ctx.fill();
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.gold;
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText("MAP — fills as you explore", VIEW.panelX + 18, VIEW.mazeY + 22);
  drawMinimap(ctx, level, timeMs);

  const statsY = VIEW.mazeY + 330;
  ctx.textAlign = "left";
  ctx.fillStyle = COLOURS.muted;
  ctx.font = "700 15px system-ui, sans-serif";
  ctx.fillText(`Explored: ${Math.round(exploredFraction(level) * 100)}% of this maze`, VIEW.panelX + 18, statsY);
  ctx.fillText(`Exit: ${exitIsOpen(level) ? "OPEN — go!" : `locked, ${level.keys.length - level.keysHeld} key(s) to find`}`, VIEW.panelX + 18, statsY + 26);
  ctx.fillText(`Run time: ${formatTime(Math.floor(run.elapsedSeconds))}   Total steps: ${run.totalSteps}`, VIEW.panelX + 18, statsY + 52);

  drawToolTray(ctx, level, statsY + 80);
  drawMessageBox(ctx, run, statsY + 216);
}

/** The minimap: explored corridors light up, exit and keys marked. */
function drawMinimap(ctx, level, timeMs) {
  const boxX = VIEW.panelX + 18;
  const boxY = VIEW.mazeY + 48;
  const boxW = VIEW.panelW - 36;
  const boxH = 250;
  ctx.fillStyle = "#04161d";
  roundRect(ctx, boxX, boxY, boxW, boxH, 12);
  ctx.fill();
  const cell = Math.min(boxW / level.maze.width, boxH / level.maze.height);
  const ox = boxX + (boxW - cell * level.maze.width) / 2;
  const oy = boxY + (boxH - cell * level.maze.height) / 2;
  for (let y = 0; y < level.maze.height; y++) {
    for (let x = 0; x < level.maze.width; x++) {
      const idx = cellIndex(level.maze.width, x, y);
      if (!level.explored[idx]) continue;
      ctx.fillStyle = "#2a7d94";
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      const walls = level.maze.walls[idx];
      ctx.fillStyle = "#e8b34b";
      const t = Math.max(1, cell * 0.22);
      if (walls & WALL_NORTH) ctx.fillRect(ox + x * cell, oy + y * cell, cell, t);
      if (walls & WALL_WEST) ctx.fillRect(ox + x * cell, oy + y * cell, t, cell);
      if (walls & WALL_EAST) ctx.fillRect(ox + (x + 1) * cell - t, oy + y * cell, t, cell);
      if (walls & WALL_SOUTH) ctx.fillRect(ox + x * cell, oy + (y + 1) * cell - t, cell, t);
    }
  }
  for (const key of level.keys) {
    if (key.taken) continue;
    if (!level.explored[cellIndex(level.maze.width, key.x, key.y)]) continue;
    drawSunKey(ctx, ox + key.x * cell + cell / 2, oy + key.y * cell + cell / 2, Math.max(3, cell * 0.3));
  }
  const exitPulse = 0.5 + 0.5 * Math.sin(timeMs / 240);
  glowDisc(ctx, ox + level.exit.x * cell + cell / 2, oy + level.exit.y * cell + cell / 2, cell * (0.9 + exitPulse * 0.3), "rgba(255, 207, 63, 0.55)");
  ctx.fillStyle = COLOURS.exit;
  ctx.font = `800 ${Math.max(9, cell * 0.85)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  const miniExitX = Math.min(Math.max(ox + level.exit.x * cell + cell / 2, ox + cell * 1.1), ox + level.maze.width * cell - cell * 1.1);
  ctx.fillText("EXIT", miniExitX, oy + level.exit.y * cell + cell / 2);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(ox + level.player.px * cell + cell / 2, oy + level.player.py * cell + cell / 2, Math.max(3, cell * 0.34), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Held tools with icons and remaining hammer uses. */
function drawToolTray(ctx, level, y) {
  ctx.textAlign = "left";
  ctx.fillStyle = COLOURS.gold;
  ctx.font = "800 19px system-ui, sans-serif";
  ctx.fillText("TOOLS", VIEW.panelX + 18, y);
  const entries = [
    { kind: "torch", held: level.heldTools.torch, note: "bigger light" },
    { kind: "compass", held: level.heldTools.compass, note: "points the way" },
    { kind: "hammer", held: level.heldTools.hammer > 0, note: `H breaks a wall x${level.heldTools.hammer}` },
    { kind: "boots", held: level.heldTools.boots, note: "faster steps" },
  ];
  entries.forEach((entry, i) => {
    const x = VIEW.panelX + 18 + (i % 2) * 178;
    const rowY = y + 32 + Math.floor(i / 2) * 48;
    ctx.globalAlpha = entry.held ? 1 : 0.32;
    ctx.fillStyle = entry.held ? "#12414f" : "#0a2b36";
    roundRect(ctx, x, rowY - 20, 168, 44, 10);
    ctx.fill();
    drawToolIcon(ctx, entry.kind, x + 24, rowY + 2, 15);
    ctx.fillStyle = COLOURS.ink;
    ctx.font = "700 15px system-ui, sans-serif";
    ctx.fillText(entry.kind[0].toUpperCase() + entry.kind.slice(1), x + 48, rowY - 6);
    ctx.fillStyle = COLOURS.muted;
    ctx.font = "400 12px system-ui, sans-serif";
    ctx.fillText(entry.held ? entry.note : "not found yet", x + 48, rowY + 12);
    ctx.globalAlpha = 1;
  });
}

/** The current hint or event message, wrapped to two lines. */
function drawMessageBox(ctx, run, y) {
  ctx.fillStyle = "#12414f";
  roundRect(ctx, VIEW.panelX + 18, y - 16, VIEW.panelW - 36, 58, 10);
  ctx.fill();
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "600 16px system-ui, sans-serif";
  ctx.textAlign = "left";
  const text = run.messageTimer > 0 && run.message ? run.message : "Collect every sun key, then reach the EXIT.";
  wrapText(ctx, text, VIEW.panelX + 30, y + 4, VIEW.panelW - 60, 20);
}

/** Always-visible controls bar along the bottom. */
function drawControlsBar(ctx, run) {
  ctx.fillStyle = COLOURS.panel;
  roundRect(ctx, 12, VIEW.controlsY, VIEW.width - 24, 74, 14);
  ctx.fill();
  ctx.strokeStyle = COLOURS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "700 19px system-ui, sans-serif";
  ctx.fillText(
    "Move: WASD / Arrows  ·  Click a corridor to walk there  ·  H: hammer  ·  P / Esc: pause  ·  M: sound  ·  R: restart",
    VIEW.width / 2, VIEW.controlsY + 26,
  );
  ctx.fillStyle = COLOURS.muted;
  ctx.font = "400 15px system-ui, sans-serif";
  ctx.fillText(
    run.mode === "title"
      ? "Press Enter or click Start to light your lantern."
      : "Wisps hunt you by the shortest path — break line of sight at junctions. Sentries patrol fixed routes.",
    VIEW.width / 2, VIEW.controlsY + 54,
  );
}

/** Title screen over a dimmed first maze. */
function drawTitleScreen(ctx, run, timeMs) {
  dimScreen(ctx, 0.72);
  panelBox(ctx, 300, 150, 680, 470);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.gold;
  ctx.font = "800 54px system-ui, sans-serif";
  ctx.fillText("Lantern Labyrinth", VIEW.width / 2, 225);
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "600 21px system-ui, sans-serif";
  const lines = [
    "Carry your lantern through five foggy mazes.",
    "Find every sun key to open the glowing EXIT door,",
    "then reach it before the timer runs out.",
    "",
    "Your map fills in as you explore. Wisps hunt you,",
    "sentries patrol, and tools change your route:",
    "torch light, compass arrows, hammer shortcuts, fast boots.",
    "",
    "Move with WASD / arrows, or click a corridor to walk there.",
    "H breaks a wall · P pauses · M mutes · 3 hearts per run",
  ];
  lines.forEach((text, i) => ctx.fillText(text, VIEW.width / 2, 282 + i * 27));
  const pulse = 0.5 + 0.5 * Math.sin(timeMs / 300);
  ctx.fillStyle = pulse > 0.5 ? COLOURS.gold : "#ffb03a";
  roundRect(ctx, VIEW.width / 2 - 130, 548, 260, 56, 16);
  ctx.fill();
  ctx.fillStyle = "#173f4d";
  ctx.font = "800 26px system-ui, sans-serif";
  ctx.fillText("▶  START RUN", VIEW.width / 2, 577);
}

/** Pause overlay. */
function drawPausedPanel(ctx) {
  dimScreen(ctx, 0.6);
  panelBox(ctx, 440, 300, 400, 190);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.gold;
  ctx.font = "800 40px system-ui, sans-serif";
  ctx.fillText("PAUSED", VIEW.width / 2, 360);
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "600 19px system-ui, sans-serif";
  ctx.fillText("Press P or Esc to keep exploring.", VIEW.width / 2, 412);
  ctx.fillText("R restarts the whole run.", VIEW.width / 2, 442);
}

/** Between-level panel with the time bonus. */
function drawLevelClearPanel(ctx, run) {
  dimScreen(ctx, 0.55);
  panelBox(ctx, 340, 230, 600, 330);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.good;
  ctx.font = "800 44px system-ui, sans-serif";
  ctx.fillText(`LEVEL ${run.levelIndex + 1} CLEAR!`, VIEW.width / 2, 300);
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "600 21px system-ui, sans-serif";
  const stats = run.finalStats;
  ctx.fillText(`Time bonus: +${stats ? stats.timeBonus : 0}   Score: ${run.score}`, VIEW.width / 2, 356);
  ctx.fillText(`Steps so far: ${run.totalSteps}   Hearts left: ${run.hearts}`, VIEW.width / 2, 392);
  ctx.fillText(`Next: level ${run.levelIndex + 2} — a larger maze awaits.`, VIEW.width / 2, 428);
  ctx.fillStyle = COLOURS.gold;
  roundRect(ctx, VIEW.width / 2 - 140, 462, 280, 54, 16);
  ctx.fill();
  ctx.fillStyle = "#173f4d";
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText("NEXT LEVEL ▶", VIEW.width / 2, 490);
}

/** Victory panel after the fifth maze, with final run stats. */
function drawVictoryPanel(ctx, run) {
  dimScreen(ctx, 0.5);
  panelBox(ctx, 320, 210, 640, 380);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.gold;
  ctx.font = "800 48px system-ui, sans-serif";
  ctx.fillText("★ VICTORY ★", VIEW.width / 2, 282);
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText("All five labyrinths lit — the lantern keeper prevails!", VIEW.width / 2, 330);
  drawFinalStats(ctx, run, 378);
  ctx.fillStyle = COLOURS.gold;
  roundRect(ctx, VIEW.width / 2 - 140, 500, 280, 54, 16);
  ctx.fill();
  ctx.fillStyle = "#173f4d";
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText("PLAY AGAIN (R)", VIEW.width / 2, 528);
}

/** Game-over panel: TIME UP or caught, with run stats. */
function drawGameOverPanel(ctx, run) {
  dimScreen(ctx, 0.58);
  panelBox(ctx, 320, 210, 640, 380);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const timeUp = run.endReason.startsWith("TIME UP");
  ctx.fillStyle = COLOURS.sentry;
  ctx.font = "800 50px system-ui, sans-serif";
  ctx.fillText(timeUp ? "TIME UP" : "GAME OVER", VIEW.width / 2, 282);
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "600 21px system-ui, sans-serif";
  ctx.fillText(run.endReason || "The run ended in the dark.", VIEW.width / 2, 330);
  drawFinalStats(ctx, run, 378);
  ctx.fillStyle = COLOURS.gold;
  roundRect(ctx, VIEW.width / 2 - 140, 500, 280, 54, 16);
  ctx.fill();
  ctx.fillStyle = "#173f4d";
  ctx.font = "800 24px system-ui, sans-serif";
  ctx.fillText("TRY AGAIN (R)", VIEW.width / 2, 528);
}

/** Shared final-stat lines for victory and game over. */
function drawFinalStats(ctx, run, y) {
  const stats = run.finalStats || {
    score: run.score, steps: run.totalSteps, keys: run.totalKeys,
    seconds: Math.floor(run.elapsedSeconds), levelReached: run.levelIndex + 1,
  };
  ctx.fillStyle = COLOURS.ink;
  ctx.font = "700 23px system-ui, sans-serif";
  ctx.fillText(`Final score: ${stats.score}`, VIEW.width / 2, y);
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText(
    `Level reached: ${stats.levelReached} / 5   Sun keys: ${stats.keys}`,
    VIEW.width / 2, y + 36,
  );
  ctx.fillText(
    `Total steps: ${stats.steps}   Run time: ${formatTime(stats.seconds)}`,
    VIEW.width / 2, y + 68,
  );
}

/** Semi-transparent dark veil behind panels. */
function dimScreen(ctx, alpha) {
  ctx.fillStyle = `rgba(3, 14, 19, ${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

/** Rounded panel with a golden edge. */
function panelBox(ctx, x, y, w, h) {
  ctx.fillStyle = "#0a2e3a";
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = COLOURS.gold;
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Soft radial glow disc behind important items. */
function glowDisc(ctx, x, y, radius, colour) {
  const gradient = ctx.createRadialGradient(x, y, 1, x, y, radius);
  gradient.addColorStop(0, colour);
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** One straight line segment. */
function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Rounded rectangle path (fill or stroke afterwards). */
function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Simple word wrap for the message box. */
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let lineText = "";
  let cursorY = y;
  for (const word of words) {
    const trial = lineText ? `${lineText} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && lineText) {
      ctx.fillText(lineText, x, cursorY);
      lineText = word;
      cursorY += lineHeight;
    } else {
      lineText = trial;
    }
  }
  if (lineText) ctx.fillText(lineText, x, cursorY);
}

/** Seconds as m:ss for timers and run times. */
export function formatTime(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
