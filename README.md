# Lantern Labyrinth — a timed maze run

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/firehorse20/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/firehorse20/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Carry your lantern through five foggy, procedurally generated mazes. Find every **sun key** to open the glowing **EXIT** door, then reach it before the countdown runs out. Your minimap fills in as you explore; wisps hunt you by the shortest path, sentries patrol fixed routes, and tools change which route is worth taking. Every run is timed and counted — timer, steps and score are always on screen.

Bounty: https://make.fun/bounty/best-maze-game-20261212-1200

## How to play

- **Goal:** collect all sun keys in the maze (2–3 per level) to unlock the exit, then step through it. Clear all five levels to win.
- **Fog & map:** your lantern reveals nearby corridors; explored cells stay lit on the minimap, which also marks the exit.
- **Enemies:** wisps pathfind toward you (slower than you, but relentless); sentries walk fixed patrols. A touch costs one of your 3 hearts. Lose all hearts — or let the timer hit zero — and the run ends.
- **Tools:** the **torch** widens your lantern light, the **compass** points to the nearest key and then the exit, the **hammer** breaks one wall per use to open shortcuts, and the **boots** make you faster.
- **Scoring:** 100 per sun key, 40 per tool, 250 per level, plus 4 points for every second left on the clock.

Levels grow from 15×11 to 27×19, with more keys, more enemies and tighter time.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move |
| Mouse click on a corridor | Pathfind and walk there |
| H | Use hammer on an adjacent wall |
| P / Esc | Pause |
| M | Mute / unmute sound |
| R | Restart the run |
| Enter / Space | Start, next level, play again |

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. Node 22 or later, no dependencies, no build step and no network requests: the game is plain static files under `game/` (vanilla Canvas 2D and WebAudio sound effects generated in code). `main.ts` hands the entry in for the make.fun bounty, writing `dossier.json` from `game/` and `screenshots/`.

Add `?seed=N` to the URL for a different set of mazes; every run is reproducible from its seed.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
