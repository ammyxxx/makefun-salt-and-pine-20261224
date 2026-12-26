// Deterministic screenshot scenarios (?shot=cover|map|quest|vehicle).
// Each one places the real game in a representative moment — same code,
// same renderer, fixed seed — so screenshots are honest renders.
// Seventh pass: close camera (zoom ~1.6, one road + both verges in
// frame) on the doubled continent, cover shot with the view turned.
import { TOWERS } from './world-gen.js';
import { updateTitle } from './title.js';
import { startOpeningDialogue } from './quests.js';

function setQuestProgress(state, litIds, crystals, landmarkIds) {
  state.quest.exploredTrail = [];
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


// Fog-of-war trail: interpolate walked roads into explored points,
// exactly as recordExplored would have banked them in real play.
function seedTrail(state, polylines) {
  const trail = state.quest.exploredTrail;
  for (const line of polylines) {
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, ay] = line[i], [bx, by] = line[i + 1];
      const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 150));
      for (let k = 0; k < steps; k++) trail.push([ax + (bx - ax) * k / steps, ay + (by - ay) * k / steps]);
    }
    trail.push(line[line.length - 1]);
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
    // Hero shot, dense first frame: rider entering Pine Hollow's
    // mukeleng lane at dusk — log houses and pines crowd both
    // verges, the road leads the eye north to lit Pinewatch's
    // pillar, HUD/minimap/objective/squall countdown all visible.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 13, ['lighthouse', 'windmill', 'giantpine']);
    placePlayer(state, 1300, 1690, 'beast', 1, 20, -420);
    state.camera = { x: 1300, y: 1690, zoom: 1.65, angle: -1.44 + Math.PI / 2, yaw: -1.44, pitchDeg: 8 };
    state.dayT = 0.74;
    state.time = 58; // squall front in 19s: countdown bar turns amber
    state.weather.kind = 'petals';
    state.quest.visitedRegions = new Set(['town:pinehollow', 'biome:forest', 'biome:beach']);
    seedTrail(state, [[[960, 2360], [1060, 1880], [1300, 1400], [1300, 1690]]]);
    state.quest.regionToast = null;
  } else if (name === 'map') {
    // The whole doubled continent on parchment: all five towers,
    // progress 02/05, beam arc joining the lit pair.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 21,
      ['lighthouse', 'windmill', 'giantpine', 'mirrorlake', 'crystalcave']);
    placePlayer(state, 2560, 1840, 'foot', 1, 0, 0);
    state.camera = { x: 2560, y: 1840, zoom: 1.65, angle: 0 };
    state.dayT = 0.42;
    state.mapOpen = true;
    // Walked: Brinehaven -> Saltmere coast road, Pine Hollow ->
    // Saltmere forest road. Lit Brinewatch/Pinewatch reveal the
    // Salt Coast + Pine Forest regions whole; the east is fog.
    seedTrail(state, [
      [[960, 2360], [1440, 2170], [1980, 1970], [2560, 1840]],
      [[1300, 1400], [1840, 1130], [2180, 1530], [2560, 1840]],
    ]);
  } else if (name === 'quest') {
    // Visual-novel dialogue shot: Elder Maren portrait top-left of
    // the bottom box, surveyor on the right, name/line/choices,
    // back-view camera facing her in Saltmere.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 13, ['giantpine', 'lighthouse', 'windmill']);
    placePlayer(state, 2552, 1965, 'foot', 1, 0, -60);
    state.camera = { x: 2552, y: 1965, zoom: 1.65, angle: -1.57 + Math.PI / 2, yaw: -1.57 };
    state.dayT = 0.5;
    state.time = 44; // squall in 33s
    state.weather.kind = 'petals';
    state.quest.showRouteChoice = false;
    seedTrail(state, [[[1980, 1970], [2560, 1840], [2552, 1965]]]);
    state.quest.dialogue = {
      speaker: 'Elder Maren',
      lines: ['Two beacons burn, surveyor. The road north is long, and the squall keeps its own counsel.'],
      index: 0,
      choiceIndex: 0,
    };
  } else if (name === 'vehicle') {
    // Night-contrast shot: skiff on Mirror Lake after dark at close
    // zoom, view turned along the water, lit-tower pillars and beam
    // arcs over black water, squall countdown still ticking.
    setQuestProgress(state, ['pinewatch', 'saltspire', 'frostwatch'], 25,
      ['mirrorlake', 'crystalcave', 'crownpeak', 'windmill']);
    // Close to the south shore so Dunecamp's ayiwang blocks and
    // Dunewatch fill the background instead of empty night water.
    placePlayer(state, 4180, 2335, 'boat', 1, 300, 210);
    state.camera = { x: 4180, y: 2335, zoom: 1.65, angle: 0.82 + Math.PI / 2, yaw: 0.82 };
    state.dayT = 0.9;
    seedTrail(state, [
      [[2560, 1840], [3040, 2090], [3620, 2380], [3580, 2150]],
      [[3580, 2150], [3900, 2250], [4180, 2335]],
    ]);
    state.time = 30;
    state.weather.kind = 'motes';
  } else if (name === 'title') {
    // Conventional start screen mid-cinematic: orbiting the second
    // tower, Start Game selected, no NPC carousel.
    state.screen = 'title';
    placePlayer(state, 2470, 1930, 'foot', 1, 0, 0);
    state.camera = { x: 2470, y: 1930, zoom: 1.65, angle: 0, yaw: -Math.PI / 2 };
    state.title.orbitT = 9.6;
    state.title.menuIndex = 0;
    updateTitle(state, 0);
  } else if (name === 'opening') {
    // Opening visual-novel scene just after Start Game: second
    // teller (Sella of Brinehaven) mid-story, NPC top-left,
    // surveyor bottom-right, Continue / Skip intro choices.
    placePlayer(state, 2470, 1930, 'foot', 1, 0, 0);
    state.camera = { x: 2470, y: 1930, zoom: 1.65, angle: -1.04 + Math.PI / 2, yaw: -1.04 };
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
