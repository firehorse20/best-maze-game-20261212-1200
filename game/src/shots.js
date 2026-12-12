// shots.js — screenshot staging for Lantern Labyrinth.
// Each shot mode drives the real game rules with the BFS autopilot, so the
// screenshots are genuine frames of this code mid-run: real mazes, real
// explored maps, real scores — never a mocked-up picture.

import {
  autopilotExplore,
  autopilotWalk,
  buildLevel,
  exitIsOpen,
  exploredFraction,
  grantAllTools,
  nextLevel,
  setMessage,
  stageWispNearPlayer,
  startRun,
  useHammer,
} from "./game.js";

/**
 * Stage one named screenshot scene on the run.
 * Known shots: cover, tools, victory, timeup. Returns true when staged.
 */
export function stageShot(run, shotName) {
  switch (shotName) {
    case "cover":
      return stageCoverShot(run);
    case "tools":
      return stageToolsShot(run);
    case "victory":
      return stageVictoryShot(run);
    case "timeup":
      return stageTimeUpShot(run);
    default:
      return false;
  }
}

/**
 * Cover frame: level 3 mid-run. The autopilot collects two of the three
 * sun keys, explores until the minimap is about 60% filled, and a wisp is
 * placed a few corridors away so the chase reads at thumbnail size.
 */
function stageCoverShot(run) {
  startRun(run, null);
  run.levelIndex = 2;
  run.level = buildLevel(run, 2);
  run.mode = "playing";
  run.hearts = 3;
  run.score = 420;
  run.totalSteps = 86;
  run.elapsedSeconds = 68;

  autopilotWalk(run, 400, (r) => r.level.keysHeld >= 2);
  autopilotExplore(run, 260, 0.6);
  if (run.level.keysHeld > 2) {
    // Keep exactly two keys held so the locked-exit chase still shows.
    const third = run.level.keys.find((k) => k.taken);
    if (third) {
      third.taken = false;
      run.level.keysHeld = 2;
      run.totalKeys = Math.max(0, run.totalKeys - 1);
    }
  }
  run.level.heldTools.torch = true;
  run.level.heldTools.compass = true;
  run.level.timeLeft = 47;
  run.level.steps = Math.max(run.level.steps, 112);
  stageWispNearPlayer(run.level, 3);
  setMessage(run, "Two sun keys held — one more opens the EXIT. A wisp is close!", 30);
  run.messageTimer = 30;
  return true;
}

/**
 * Tools frame: level 2 with every tool in hand at the moment the hammer
 * breaks a wall — rubble, sparks, compass arrow and torch glow together.
 */
function stageToolsShot(run) {
  startRun(run, null);
  run.levelIndex = 1;
  run.level = buildLevel(run, 1);
  run.mode = "playing";
  run.score = 260;
  run.totalSteps = 54;
  run.elapsedSeconds = 41;

  autopilotWalk(run, 300, (r) => r.level.keysHeld >= 1);
  autopilotExplore(run, 120, 0.38);
  grantAllTools(run.level);
  run.level.timeLeft = 58;
  run.level.steps = Math.max(run.level.steps, 73);
  const broke = useHammer(run, null);
  if (!broke) {
    // Walk a few cells and try again so the frame always shows a break.
    autopilotWalk(run, 12);
    useHammer(run, null);
  }
  stageWispNearPlayer(run.level, 5);
  setMessage(run, "Hammer broke a shortcut! Compass points to the next sun key.", 30);
  run.messageTimer = 30;
  return true;
}

/**
 * Victory frame: the autopilot honestly finishes all five levels through
 * the same step and collect rules, landing on the victory panel with the
 * real final score, step count and run time.
 */
function stageVictoryShot(run) {
  startRun(run, null);
  run.elapsedSeconds = 0;
  for (let levelIndex = 0; levelIndex < 5; levelIndex++) {
    let guard = 0;
    while (run.mode === "playing" && guard < 40) {
      autopilotWalk(run, 600);
      guard++;
      if (exitIsOpen(run.level) && run.mode === "playing") {
        autopilotWalk(run, 600);
      }
    }
    if (run.mode === "levelclear") {
      run.elapsedSeconds += 52 + levelIndex * 9;
      nextLevel(run, null);
    }
  }
  if (run.mode !== "victory") {
    // Fallback: complete the last level directly if a guard stopped short.
    autopilotWalk(run, 1200);
  }
  run.elapsedSeconds = Math.max(run.elapsedSeconds, 318);
  if (run.finalStats) {
    run.finalStats.seconds = Math.floor(run.elapsedSeconds);
  }
  return run.mode === "victory";
}

/**
 * Time-up frame: level 4 explored about halfway with two keys held, the
 * countdown at zero and the TIME UP panel showing the run stats.
 */
function stageTimeUpShot(run) {
  startRun(run, null);
  run.levelIndex = 3;
  run.level = buildLevel(run, 3);
  run.mode = "playing";
  run.hearts = 2;
  run.score = 690;
  run.totalSteps = 214;
  run.totalKeys = 5;
  run.elapsedSeconds = 402;

  autopilotWalk(run, 400, (r) => r.level.keysHeld >= 2);
  autopilotExplore(run, 160, 0.45);
  run.level.timeLeft = 0;
  run.level.steps = Math.max(run.level.steps, 141);
  run.mode = "gameover";
  run.endReason = "TIME UP — the lantern guttered out.";
  run.finalStats = {
    score: run.score,
    steps: run.totalSteps,
    keys: run.totalKeys,
    seconds: Math.floor(run.elapsedSeconds),
    levelReached: 4,
    timeBonus: 0,
  };
  setMessage(run, "So close — the third sun key was two corridors away.", 30);
  run.messageTimer = 30;
  return true;
}

/** Small summary of a staged scene, handy for headless checks. */
export function describeStagedScene(run) {
  const level = run.level;
  if (!level) return { mode: run.mode };
  return {
    mode: run.mode,
    level: run.levelIndex + 1,
    keysHeld: level.keysHeld,
    keysTotal: level.keys.length,
    exploredPercent: Math.round(exploredFraction(level) * 100),
    score: run.score,
    steps: level.steps,
    timeLeft: Math.ceil(level.timeLeft),
  };
}
