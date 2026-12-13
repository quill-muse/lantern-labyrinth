// Lantern Labyrinth — make.fun hand-in program.
//
// The game itself is the static site in game/ (index.html plus ES modules in
// game/src/, no build step, no network). Running this file with Node copies
// game/ and screenshots/ into the output directory and writes dossier.json
// there using the vendored make.fun library, which is the summary the judge
// reads. In the grader's container the output is /output; locally, point
// MAKEFUN_OUTPUT_DIR at a scratch folder instead:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// To play the game itself, serve game/ with any static file server, e.g.
//   python3 -m http.server --directory game 8080
// then open the page in a browser.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer's own limits: at most 4 screenshots of 256 KiB
// each, a bounded game tree, and a dossier text budget. Handing the same
// numbers to buildDossier means a local run refuses exactly what the
// scorer would refuse, before anything is submitted.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) {
    cpSync(from, to, { recursive: true });
  }
}

// Preflight: fail early with a plain-language message if the two pieces the
// judge needs are not where they belong, instead of a cryptic copy error.
for (const required of ['game/index.html', 'game/src/main.js']) {
  if (!existsSync(join(repoRoot, required))) {
    console.error(`lantern-labyrinth: missing ${required} — run this from the repository root.`);
    process.exit(1);
  }
}
const shotCount = existsSync(join(repoRoot, 'screenshots'))
  ? readdirSync(join(repoRoot, 'screenshots')).filter((n) => !n.startsWith('.')).length
  : 0;
if (shotCount === 0) {
  console.error('lantern-labyrinth: screenshots/ is empty — the first image is the cover.');
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
copyTree('game');
copyTree('screenshots');
console.log(`lantern-labyrinth: copied game/ and ${shotCount} screenshot(s) to ${outputDir}`);

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`lantern-labyrinth: wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`lantern-labyrinth: dossier refused: ${err.message}`);
    console.error('Fix the entry and run again locally before submitting.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
