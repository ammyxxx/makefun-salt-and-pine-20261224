// Deterministic screenshot scenarios (?shot=cover|map|quest|vehicle).
// Each one places the real game in a representative moment — same code,
// same renderer, fixed seed — so screenshots are honest renders.
// Seventh pass: close camera (zoom ~1.6, one road + both verges in
// frame) on the doubled continent, cover shot with the view turned.
import { TOWERS } from './world-gen.js';
import { updateTitle } from './title.js';
import { startOpeningDialogue } from './quests.js';
import { dialogueForNpc } from './npc-dialogue.js';

function setQuestProgress(state, litIds, crystals, landmarkIds) {
  state.quest.stage = 'light-towers';
  state.quest.litTowers = new Set(litIds);
  state.quest.crystals = crystals;
  state.quest.discovered = new Set(landmarkIds);
  let taken = 0;
  for (const crystal of state.world.crystals) {
    crystal.taken = taken < crystals;
    taken += 1;
  }
}



function placePlayer(state, x, y, mode, facing, vx, vy) {
  const p = state.player;
  p.x = x; p.y = y; p.mode = mode; p.facing = facing;
  p.vx = vx; p.vy = vy; p.moving = Math.hypot(vx, vy) > 24;
  p.speedNow = Math.hypot(vx, vy);
  p.phase = 2.4; p.stamina = 86; p.onRoad = mode !== 'boat';
  if (mode === 'beast') {
    state.vehicles.beast.x = x; state.vehicles.beast.y = y;
    state.vehicles.beast.facing = facing; state.vehicles.beast.phase = 2.4;
  }
  if (mode === 'boat') {
    state.vehicles.boat.x = x; state.vehicles.boat.y = y;
    state.vehicles.boat.facing = facing; state.vehicles.boat.phase = 1.2;
  }
}

export function applyShotScenario(state, name) {
  state.screen = 'play';
  state.mapOpen = false;
  state.quest.banner = null;
  state.quest.dialogue = null;
  state.time = 14.6;

  if (name === 'cover') {
    // Hero shot, tower-as-subject (tonight's optimisation): due east
    // of Brinewatch looking west — the tower stands dead centre at
    // ~40% of frame height, whole and uncut, sea behind it, fishing
    // village left, pier right, rider on the tower axis in the
    // foreground. Four towers lit, Brinewatch is the fifth, the
    // sixth slot still a dashed '?' in the quest card.
    setQuestProgress(state, ['frostwatch', 'saltspire', 'dunewatch', 'pinewatch'], 13,
      ['lighthouse', 'windmill', 'giantpine', 'mirrorlake', 'crystalcave']);
    placePlayer(state, 2520, 2240, 'beast', -1, -390, 0);
    state.camera = { x: 2520, y: 2240, zoom: 1.05, angle: Math.PI + Math.PI / 2, yaw: Math.PI, pitchDeg: 8, frameX: 640 };
    state.dayT = 0.42;
    state.time = 58; // squall front in 19s: countdown bar turns amber
    state.weather.kind = 'salt';
    state.quest.visitedRegions = new Set(['town:brinehaven', 'biome:beach', 'biome:forest']);
    state.quest.regionToast = null;
  } else if (name === 'map') {
    // The whole doubled continent on parchment: all five towers,
    // progress 02/05, beam arc joining the lit pair.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 21,
      ['lighthouse', 'windmill', 'giantpine', 'mirrorlake', 'crystalcave']);
    placePlayer(state, 3760, 1840, 'foot', 1, 0, 0);
    state.camera = { x: 3760, y: 1840, zoom: 1.65, angle: 0 };
    state.dayT = 0.42;
    state.mapOpen = true;
    // No fog of war: the whole continent chart shows at 02/05 —
    // all five towns, towers, roads and region names visible.
  } else if (name === 'quest') {
    // Visual-novel dialogue shot: Elder Maren portrait top-left of
    // the bottom box, surveyor on the right, name/line/choices,
    // back-view camera facing her in Saltmere.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 13, ['giantpine', 'lighthouse', 'windmill']);
    placePlayer(state, 3752, 1965, 'foot', 1, 0, -60);
    state.camera = { x: 3752, y: 1965, zoom: 1.65, angle: -1.57 + Math.PI / 2, yaw: -1.57 };
    state.dayT = 0.5;
    state.time = 44; // squall in 33s
    state.weather.kind = 'petals';
    state.quest.showRouteChoice = false;
    // Her five-line story dialogue, on the closing secret (5/5).
    state.quest.dialogue = dialogueForNpc(state.world.npcs.find((n) => n.elder));
    state.quest.dialogue.index = 4;
    state.quest.dialogue.choiceIndex = 0;
  } else if (name === 'vehicle') {
    // Night-contrast shot: skiff on Mirror Lake after dark at close
    // zoom, view turned along the water, lit-tower pillars and beam
    // arcs over black water, squall countdown still ticking.
    setQuestProgress(state, ['pinewatch', 'saltspire', 'frostwatch'], 25,
      ['mirrorlake', 'crystalcave', 'crownpeak', 'windmill']);
    // Close to the south shore so Dunecamp's ayiwang blocks and
    // Dunewatch fill the background instead of empty night water.
    placePlayer(state, 5380, 2335, 'boat', 1, 300, 210);
    state.camera = { x: 5380, y: 2335, zoom: 1.65, angle: 0.82 + Math.PI / 2, yaw: 0.82 };
    state.dayT = 0.74; // warm dusk, not near-black night: sail and shore stay readable
    state.time = 30;
    state.weather.kind = 'motes';
  } else if (name === 'sixth') {
    // The sixth tower lit (zhi: 仙岛是第六塔): all five town towers
    // burn, the Fairy Isle pagoda answers — gold pillar, tier halos,
    // convergence arcs. Player on foot south of the pagoda looking
    // north up the island path, pagoda centred.
    setQuestProgress(state, ['frostwatch', 'saltspire', 'dunewatch', 'pinewatch', 'brinewatch'], 31,
      ['lighthouse', 'windmill', 'giantpine', 'mirrorlake', 'crystalcave', 'gullrock']);
    state.quest.stage = 'complete';
    state.quest.sixthLit = true;
    placePlayer(state, 430, 940, 'foot', 1, 0, -60);
    state.camera = { x: 430, y: 940, zoom: 1.0, angle: -Math.PI / 2 + Math.PI / 2, yaw: -Math.PI / 2, pitchDeg: 4, frameX: 640, frameY: 420 };
    state.dayT = 0.74; // warm dusk: gold pillar reads against the sky
    state.time = 30;
    state.weather.kind = 'motes';
    state.quest.visitedRegions = new Set(['town:brinehaven', 'biome:beach']);
    state.quest.regionToast = null;
  } else if (name === 'title') {
    // Conventional start screen mid-cinematic: orbiting the second
    // tower, Start Game selected, no NPC carousel.
    state.screen = 'title';
    placePlayer(state, 3670, 1930, 'foot', 1, 0, 0);
    state.camera = { x: 3670, y: 1930, zoom: 1.65, angle: 0, yaw: -Math.PI / 2 };
    state.title.orbitT = 9.6;
    state.title.menuIndex = 0;
    updateTitle(state, 0);
  } else if (name === 'opening') {
    // Opening visual-novel scene just after Start Game: second
    // teller (Sella of Brinehaven) mid-story, NPC top-left,
    // surveyor bottom-right, Continue / Skip intro choices.
    placePlayer(state, 3670, 1930, 'foot', 1, 0, 0);
    state.camera = { x: 3670, y: 1930, zoom: 1.65, angle: -1.04 + Math.PI / 2, yaw: -1.04 };
    state.dayT = 0.62;
    state.time = 44;
    state.weather.kind = 'petals';
    startOpeningDialogue(state);
    state.quest.dialogue.index = 1;
  }
  return state;
}

export const SHOT_NAMES = ['cover', 'map', 'quest', 'vehicle'];
void TOWERS;
