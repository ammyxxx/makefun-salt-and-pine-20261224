// SALT & PINE — squall every 95s, beam fast-travel, 6 towers (judge map):
// Scale: 5 districts/towns, 6 towers (5 town + Fairy Isle pagoda sixth), 17 landmarks, 48 crystals, 20 named
// NPCs (each 5-line story dialogue, npc-dialogue.js), 20 animals,
// 2 vehicles (beast+skiff), 62 houses, 2000 trees,
// 460 rocks, 8338 decor, 44 town props, 9 bridges, 15 lamps, 8 signs,
// 6400x3400 continent, 11 roads, 2 rivers, 2 lakes. Weather rule: squall
// front every ~95s slows all travel; beam rule: T fast-travels between
// lit towers for 30 stamina; sea rule: Gerstner wave field +
// four-point boat buoyancy (heave/pitch/roll, waves.js); road rule: foot/beast stay in the road
// corridor + town plazas + tower grounds, scenery is look-only;
// camera rule: back-view camera square behind the surveyor (pitch
// 10deg, cover 8deg, horizon 27.8%, pulled back, side-offset
// composition — surveyor at 43.5% across, road/town open right),
// Z/X or drag turns the view left/right, wheel zooms, compass and
// minimap wedge turn with it; off-screen entities are culled.
// 1. Survey quest: meet Elder Maren -> light 5 town towers in route order 雪原草甸沙丘松林盐海岸 -> finale:
//    sail the winding reef lane to Fairy Isle, light the sixth tower (pagoda) -> ending.
//    Code: game/src/quests.js. State: quest.stage, quest.litTowers.
// 2. Travel: foot / Bramble the land-beast / Mirror Lake skiff; roads are
//    faster, snow+sand slow boots. Code: player.js, vehicle.js, terrain.js.
// 3. World: 5 towns, 6 towers, 17 landmarks, 48 crystals, day cycle.
//    Towns are Chinese vernacular settlements, hand-planned in
//    world-gen TOWN_PLANS/LANES/PROPS: Jiaodong sea-grass stone houses
//    in a shore strip, Mongolian gers ringed round a well (doors
//    south), mukeleng log houses along forest lanes, north-east
//    courtyard compounds facing south, Xinjiang ayiwang earthen
//    flat-roof blocks on narrow alleys; wells + market stalls in all.
//    Code: world-gen.js, entities.js, render-world.js, minimap.js (M map).
// 4. Systems depth: lit towers form a beam network (rotating beams +
//    gold arcs, render-world.js/minimap.js) and T fast-travels between
//    them for 30 stamina (quests.js fastTravel); every 6 crystals =
//    +25 stamina cap/+6% stride; squall fronts slow all travel on a
//    95s cycle (state.js/player.js); ending shows score+grade.
// 5. Screenshots: cover=bright salt-coast morning, rider foreground,
//    market stalls + pier, Salt Lighthouse and Brinewatch Tower
//    centred, teal sea, HUD in corners (01/05); map=parchment
//    continent fully charted (all five towns/towers/roads/regions
//    visible, no fog of war), 02/05, beam arc + route;
//    quest=noon visual-novel dialogue in Saltmere's ger ring
//    (NPC top-left, hero bottom-right, box centre-bottom, 3 choices);
//    vehicle=dusk skiff off Dunecamp shore, ayiwang blocks +
//    Dunewatch behind. Cross-biome, cross-hour set. Visible rules: squall countdown
//    bar (95s), NPC name labels, dialogue choices. Art: hand-written
//    low-poly 3D (render-world.js): heightfield terrain, prism roofs,
//    pines built from a 6-segment bent trunk + 24 branches + 25 needle
//    pads (no cones), cylinder towers,
//    per-face sun lighting, five lighting sets (dawn/morning/noon/dusk/
//    night); deep-teal HUD plaques with double gold edge, rice-paper
//    chart (muted pigment shades + fibre speckle, fully revealed
//    continent, curled parchment corners), adaptive fog tiers
//    (clear/golden/night/squall), Salt Isle title screen. Same renderer in browser + shots.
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
