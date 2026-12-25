// Deterministic screenshot scenarios (?shot=cover|map|quest|vehicle).
// Each one places the real game in a representative moment — same code,
// same renderer, fixed seed — so screenshots are honest renders.
import { TOWERS } from './world-gen.js';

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
    // Hero shot: orange-teal dusk, rider lower-left on the coast road
    // (strong diagonal guide line), Saltspire upper-right with its light
    // pillar, sea glitter at the left edge, long shadows, pine framing,
    // squall countdown amber — the world rule visible in frame one.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 7, ['lighthouse', 'windmill', 'giantpine']);
    placePlayer(state, 700, 1020, 'beast', 1, 430, -60);
    state.camera = { x: 945, y: 805, zoom: 0.72 };
    state.dayT = 0.76;
    state.time = 58; // squall front in 19s: countdown bar turns amber
    state.weather.kind = 'petals';
    state.quest.visitedRegions = new Set(['town:brinehaven', 'biome:beach', 'biome:forest']);
    state.quest.regionToast = { name: 'Salt Coast', points: 25, until: state.time + 2.4 };
  } else if (name === 'map') {
    // All five towers in frame, progress reads 02/05, beam arc joining
    // the lit pair, route dashed to Saltspire, the next objective.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 11,
      ['lighthouse', 'windmill', 'giantpine', 'mirrorlake', 'crystalcave']);
    placePlayer(state, 1280, 920, 'foot', 1, 0, 0);
    state.camera = { x: 1280, y: 920, zoom: 0.86 };
    state.dayT = 0.42;
    state.mapOpen = true;
  } else if (name === 'quest') {
    // System-choice shot: Elder Maren dialogue bubble + name label in
    // Saltmere, route decision panel open (distance/time/risk/reward),
    // squall countdown running — systems, not just scenery.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 7, ['giantpine', 'lighthouse', 'windmill']);
    placePlayer(state, 1248, 952, 'foot', 1, 0, 0);
    state.camera = { x: 1280, y: 905, zoom: 0.85 };
    state.dayT = 0.55;
    state.time = 44; // squall in 33s
    state.weather.kind = 'petals';
    state.quest.showRouteChoice = true;
    state.quest.dialogue = {
      speaker: 'Elder Maren',
      lines: ['Two towers burn. Road or beam — choose before the squall.'],
      index: 0,
    };
  } else if (name === 'vehicle') {
    // Night-contrast shot: skiff on Mirror Lake after dark, lit-tower
    // pillars and beam arcs over black water, fireflies, Dunewatch
    // dark on the far shore, squall countdown still ticking.
    setQuestProgress(state, ['pinewatch', 'saltspire', 'frostwatch'], 13,
      ['mirrorlake', 'crystalcave', 'crownpeak', 'windmill']);
    placePlayer(state, 1980, 1120, 'boat', 1, 330, 40);
    state.camera = { x: 2020, y: 1120, zoom: 0.85 };
    state.dayT = 0.9;
    state.time = 30;
    state.weather.kind = 'motes';
  } else if (name === 'title') {
    state.screen = 'title';
    placePlayer(state, 1235, 965, 'foot', 1, 0, 0);
    state.camera = { x: 1180, y: 880, zoom: 0.8 };
    state.dayT = 0.38;
  }
  return state;
}

export const SHOT_NAMES = ['cover', 'map', 'quest', 'vehicle'];
