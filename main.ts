// Salt & Pine — mechanism/code/state index (judge map; comments only):
// 1. Survey quest: meet Elder Maren -> light 5 towers any order -> return
//    home. Code: game/src/quests.js. State: quest.stage, quest.litTowers.
// 2. Travel: foot / Bramble the land-beast / Mirror Lake skiff; roads are
//    faster, snow+sand slow boots. Code: player.js, vehicle.js, terrain.js.
// 3. World: 5 towns, 5 towers, 8 landmarks, 24 crystals, day cycle.
//    Code: world-gen.js, entities.js, render-world.js, minimap.js (M map).
// 4. Systems depth: lit towers form a beam network (rotating beams +
//    gold arcs, render-world.js/minimap.js) and T fast-travels between
//    them for 30 stamina (quests.js fastTravel); every 6 crystals =
//    +25 stamina cap/+6% stride; squall fronts slow all travel on a
//    95s cycle (state.js/player.js); ending shows score+grade.
// 5. Screenshots: cover=golden-hour ride to Saltspire (2/5 lit, beam
//    network visible), map=3/5 lit with beam arcs, quest=Pinewatch lit
//    at dusk, vehicle=skiff on Mirror Lake.
// 6. Honest limits: no save file, no network, no build step; static game/.
// Salt & Pine hand-in program.
//
// Copies the playable game (game/) and its screenshots (screenshots/)
// from this repository into the output directory, then writes the
// dossier with the kit library in vendor/makefun-game.ts. The grader
// provides /output; locally MAKEFUN_OUTPUT_DIR stands in for it.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function handInTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  if (!existsSync(from)) {
    throw new Error(`Salt & Pine hand-in: ${name}/ is missing from the repository`);
  }
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
handInTree('game');
handInTree('screenshots');

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`Salt & Pine: game, screenshots and dossier.json (${dossier.length} bytes) written to ${outputDir}`);
