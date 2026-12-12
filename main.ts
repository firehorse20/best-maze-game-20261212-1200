// Lantern Labyrinth hand-in program (Node 22, standard library only).
// Copies this repository's game/ and screenshots/ into the output folder
// (/output in the grader, MAKEFUN_OUTPUT_DIR locally) and writes
// dossier.json with the vendored make.fun library, so the judge reads
// exactly the screenshots and source outline of the game as shipped.

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = fileURLToPath(new URL(".", import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The grader's /output is a mount: create folders inside it and copy into
// them, never remove the output directory itself.
mkdirSync(join(outputDir, "game"), { recursive: true });
cpSync(join(repoRoot, "game"), join(outputDir, "game"), { recursive: true });

mkdirSync(join(outputDir, "screenshots"), { recursive: true });
const shotsSource = join(repoRoot, "screenshots");
if (existsSync(shotsSource)) {
  cpSync(shotsSource, join(outputDir, "screenshots"), { recursive: true });
}

// Caps from the bounty rules: 160 KiB of dossier text, at most four
// screenshots of 256 KiB, and a game tree within the platform limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, "dossier.json"), dossier);
  console.log(`Lantern Labyrinth: dossier.json written (${dossier.length} bytes).`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`Lantern Labyrinth: dossier refused — ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
