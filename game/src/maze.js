// maze.js — procedural maze generation and grid pathfinding.
// A maze is a grid of cells; each cell records which of its four walls stand.
// Generation uses a recursive backtracker, then a few extra walls are knocked
// down to add loops, so a wrong turn is a detour rather than a dead stop.

export const WALL_NORTH = 1;
export const WALL_EAST = 2;
export const WALL_SOUTH = 4;
export const WALL_WEST = 8;

export const DIRECTIONS = [
  { dx: 0, dy: -1, wall: WALL_NORTH, opposite: WALL_SOUTH, name: "north" },
  { dx: 1, dy: 0, wall: WALL_EAST, opposite: WALL_WEST, name: "east" },
  { dx: 0, dy: 1, wall: WALL_SOUTH, opposite: WALL_NORTH, name: "south" },
  { dx: -1, dy: 0, wall: WALL_WEST, opposite: WALL_EAST, name: "west" },
];

/** Flat index of a cell inside a width-sized grid. */
export function cellIndex(width, x, y) {
  return y * width + x;
}

/** True when (x, y) lies inside a width x height grid. */
export function insideGrid(width, height, x, y) {
  return x >= 0 && y >= 0 && x < width && y < height;
}

/**
 * Generate a maze of the given size with the supplied RNG.
 * Returns { width, height, walls } where walls[i] is a bitmask of standing
 * walls. The outer border always stays closed.
 */
export function generateMaze(width, height, rng) {
  const walls = new Uint8Array(width * height).fill(15);
  const visited = new Uint8Array(width * height);
  const stack = [{ x: 0, y: 0 }];
  visited[cellIndex(width, 0, 0)] = 1;

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (insideGrid(width, height, nx, ny) && !visited[cellIndex(width, nx, ny)]) {
        options.push({ dir, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const choice = rng.pick(options);
    carvePassage(walls, width, current.x, current.y, choice.dir);
    visited[cellIndex(width, choice.nx, choice.ny)] = 1;
    stack.push({ x: choice.nx, y: choice.ny });
  }

  addLoops(walls, width, height, rng);
  return { width, height, walls };
}

/** Remove the shared wall between a cell and its neighbour in one direction. */
export function carvePassage(walls, width, x, y, dir) {
  walls[cellIndex(width, x, y)] &= ~dir.wall;
  walls[cellIndex(width, x + dir.dx, y + dir.dy)] &= ~dir.opposite;
}

/**
 * Knock down a handful of interior walls so the maze has loops.
 * Loops make chases fair: a wisp behind you can be shaken off at a junction.
 */
function addLoops(walls, width, height, rng) {
  const loopCount = Math.max(2, Math.floor((width * height) / 55));
  let placed = 0;
  let guard = 0;
  while (placed < loopCount && guard < loopCount * 40) {
    guard++;
    const x = rng.nextInt(0, width - 1);
    const y = rng.nextInt(0, height - 1);
    const dir = rng.pick(DIRECTIONS);
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (!insideGrid(width, height, nx, ny)) continue;
    if ((walls[cellIndex(width, x, y)] & dir.wall) === 0) continue;
    carvePassage(walls, width, x, y, dir);
    placed++;
  }
}

/** True when a cell can step in the given direction (no wall in the way). */
export function canStep(maze, x, y, dir) {
  if (!insideGrid(maze.width, maze.height, x + dir.dx, y + dir.dy)) return false;
  return (maze.walls[cellIndex(maze.width, x, y)] & dir.wall) === 0;
}

/** All neighbours reachable from a cell in one step. */
export function openNeighbours(maze, x, y) {
  const result = [];
  for (const dir of DIRECTIONS) {
    if (canStep(maze, x, y, dir)) {
      result.push({ x: x + dir.dx, y: y + dir.dy, dir });
    }
  }
  return result;
}

/** Number of open sides of a cell; 1 means a dead end. */
export function openSideCount(maze, x, y) {
  let count = 0;
  for (const dir of DIRECTIONS) {
    if (canStep(maze, x, y, dir)) count++;
  }
  return count;
}

/**
 * Breadth-first distances from a start cell to every reachable cell.
 * Returns an Int32Array of step counts, -1 where unreachable.
 */
export function bfsDistances(maze, startX, startY) {
  const dist = new Int32Array(maze.width * maze.height).fill(-1);
  const queue = [{ x: startX, y: startY }];
  dist[cellIndex(maze.width, startX, startY)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    const d = dist[cellIndex(maze.width, cell.x, cell.y)];
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const idx = cellIndex(maze.width, next.x, next.y);
      if (dist[idx] === -1) {
        dist[idx] = d + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

/**
 * Shortest path from start to goal as a list of cells (goal last),
 * or null when no path exists. Used by click-to-walk, wisps and autopilot.
 */
export function bfsPath(maze, startX, startY, goalX, goalY) {
  if (startX === goalX && startY === goalY) return [];
  const cameFrom = new Int32Array(maze.width * maze.height).fill(-2);
  const queue = [{ x: startX, y: startY }];
  cameFrom[cellIndex(maze.width, startX, startY)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell.x === goalX && cell.y === goalY) break;
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const idx = cellIndex(maze.width, next.x, next.y);
      if (cameFrom[idx] === -2) {
        cameFrom[idx] = cellIndex(maze.width, cell.x, cell.y);
        queue.push(next);
      }
    }
  }
  const goalIdx = cellIndex(maze.width, goalX, goalY);
  if (cameFrom[goalIdx] === -2) return null;
  const path = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    path.push({ x: cursor % maze.width, y: Math.floor(cursor / maze.width) });
    cursor = cameFrom[cursor];
  }
  path.reverse();
  path.shift();
  return path;
}

/**
 * Choose spread-out cells for keys, tools and enemies: far from the start,
 * far from each other, and preferring dead ends so detours pay off.
 */
export function pickSpreadCells(maze, rng, count, startX, startY, avoid = []) {
  const dist = bfsDistances(maze, startX, startY);
  const banned = new Set(avoid.map((c) => cellIndex(maze.width, c.x, c.y)));
  banned.add(cellIndex(maze.width, startX, startY));
  const candidates = [];
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const idx = cellIndex(maze.width, x, y);
      if (banned.has(idx) || dist[idx] < 4) continue;
      const deadEndBonus = openSideCount(maze, x, y) === 1 ? 6 : 0;
      candidates.push({ x, y, score: dist[idx] + deadEndBonus + rng.nextFloat() * 3 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const cand of candidates) {
    if (chosen.length >= count) break;
    const tooClose = chosen.some(
      (c) => Math.abs(c.x - cand.x) + Math.abs(c.y - cand.y) < 4,
    );
    if (!tooClose) chosen.push({ x: cand.x, y: cand.y });
  }
  for (const cand of candidates) {
    if (chosen.length >= count) break;
    if (!chosen.some((c) => c.x === cand.x && c.y === cand.y)) {
      chosen.push({ x: cand.x, y: cand.y });
    }
  }
  return chosen;
}

/** The farthest reachable cell from the start — a good exit door spot. */
export function farthestCell(maze, startX, startY) {
  const dist = bfsDistances(maze, startX, startY);
  let best = { x: startX, y: startY, d: 0 };
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const d = dist[cellIndex(maze.width, x, y)];
      if (d > best.d) best = { x, y, d };
    }
  }
  return best;
}

/**
 * Build a short patrol route for a sentry: walk from a start cell choosing
 * random open turns, then patrol back and forth along that route.
 */
export function buildPatrolRoute(maze, rng, startX, startY, length = 7) {
  const route = [{ x: startX, y: startY }];
  let x = startX;
  let y = startY;
  let previous = null;
  for (let i = 0; i < length; i++) {
    const options = openNeighbours(maze, x, y).filter(
      (n) => !(previous && n.x === previous.x && n.y === previous.y),
    );
    if (options.length === 0) break;
    const next = rng.pick(options);
    previous = { x, y };
    x = next.x;
    y = next.y;
    route.push({ x, y });
  }
  return route;
}
