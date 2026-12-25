// SALT & PINE — squall every 95s, beam fast-travel, 5 towers (judge map):
// Scale: 5 districts/towns, 5 towers, 16 landmarks, 48 crystals, 20 named
// NPCs, 20 animals, 2 vehicles (beast+skiff), 59 houses, ~2000 trees,
// 5200x3400 continent, 11 roads, 2 rivers, 2 lakes. Weather rule: squall
// front every ~95s slows all travel; beam rule: T fast-travels between
// lit towers for 30 stamina; road rule: foot/beast stay in the road
// corridor + town plazas + tower grounds, scenery is look-only;
// camera rule: close zoom (road + both verges), Z/X or drag rotates
// the view, compass/minimap wedge turn with it, far scenery is a
// parallax texture layer and off-screen entities are neither drawn
// nor simulated.
// 1. Survey quest: meet Elder Maren -> light 5 towers any order -> return
//    home. Code: game/src/quests.js. State: quest.stage, quest.litTowers.
// 2. Travel: foot / Bramble the land-beast / Mirror Lake skiff; roads are
//    faster, snow+sand slow boots. Code: player.js, vehicle.js, terrain.js.
// 3. World: 5 towns, 5 towers, 16 landmarks, 48 crystals, day cycle.
//    Code: world-gen.js, entities.js, render-world.js, minimap.js (M map).
// 4. Systems depth: lit towers form a beam network (rotating beams +
//    gold arcs, render-world.js/minimap.js) and T fast-travels between
//    them for 30 stamina (quests.js fastTravel); every 6 crystals =
//    +25 stamina cap/+6% stride; squall fronts slow all travel on a
//    95s cycle (state.js/player.js); ending shows score+grade.
// 5. Screenshots: cover=close-camera dusk rider on the Brinewatch road,
//    view turned, road diagonal with salt-coast scenery both sides,
//    lit tower ahead, squall countdown amber, region +25 toast (02/05);
//    map=all 5 towers, 02/05, beam arc + route; quest=Elder Maren
//    dialogue bubble + Q route panel (distance/time/risk/reward);
//    vehicle=night skiff on Mirror Lake, beam arcs over black water.
//    Visible rules: squall countdown bar (95s), region discovery +25,
//    NPC name labels + speech bubbles (render-hud.js/render-world.js).
//    Art: deep-pine HUD #172C2B / salt #F1EBDD / amber #D1A45F, Georgia
//    titles + system-ui labels, contact shadows, water gradient+glitter,
//    tower glow, fog banks, ambient particles capped at 36. Horizon:
//    3 parallax far layers (0.08 fog ridge / 0.17 seeded tower chain /
//    0.28 far treeline, render-world.js drawHorizon, config HORIZON
//    switches), pseudo-height bright tops + dark sides (entities.js),
//    corner foreground framing under 8% of frame; presentation only,
//    zero collision change, horizon band shrinks travelling south.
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
