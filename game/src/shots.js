// Deterministic screenshot scenarios (?shot=cover|map|quest|vehicle).
// Each one places the real game in a representative moment — same code,
// same renderer, fixed seed — so screenshots are honest renders.
// Seventh pass: close camera (zoom ~1.6, one road + both verges in
// frame) on the doubled continent, cover shot with the view turned.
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
    // Hero shot, close camera: rider on the Brinewatch spur road,
    // view turned so the road runs diagonally with salt-coast scenery
    // on both sides, Brinewatch lit ahead, sea glitter at the edge,
    // squall countdown amber — the world rule visible in frame one.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 13, ['lighthouse', 'windmill', 'giantpine']);
    placePlayer(state, 1750, 2055, 'beast', -1, -420, 60);
    // 3D hero frame: third-person behind the rider, looking NW up the
    // spur road at lit Brinewatch with the salt sea on the left.
    state.camera = { x: 1750, y: 2055, zoom: 1.55, angle: -1.43, yaw: -2.72 };
    state.dayT = 0.76;
    state.time = 58; // squall front in 19s: countdown bar turns amber
    state.weather.kind = 'salt';
    state.quest.visitedRegions = new Set(['town:brinehaven', 'biome:beach', 'biome:forest']);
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
  } else if (name === 'quest') {
    // System-choice shot: Elder Maren dialogue bubble + name label in
    // Saltmere at close zoom, route decision panel open, view turned
    // a little so the plaza reads at an angle.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 13, ['giantpine', 'lighthouse', 'windmill']);
    placePlayer(state, 2552, 1868, 'foot', 1, 0, -60);
    state.camera = { x: 2552, y: 1868, zoom: 1.85, angle: 0.22, yaw: -1.35 };
    state.dayT = 0.55;
    state.time = 44; // squall in 33s
    state.weather.kind = 'petals';
    state.quest.showRouteChoice = true;
    state.quest.dialogue = {
      speaker: 'Elder Maren',
      lines: ['Two lit. Road or beam — choose.'],
      index: 0,
    };
  } else if (name === 'vehicle') {
    // Night-contrast shot: skiff on Mirror Lake after dark at close
    // zoom, view turned along the water, lit-tower pillars and beam
    // arcs over black water, squall countdown still ticking.
    setQuestProgress(state, ['pinewatch', 'saltspire', 'frostwatch'], 25,
      ['mirrorlake', 'crystalcave', 'crownpeak', 'windmill']);
    placePlayer(state, 3820, 2210, 'boat', 1, 330, 90);
    state.camera = { x: 3820, y: 2210, zoom: 1.28, angle: 2.47, yaw: 0.9 };
    state.dayT = 0.83;
    state.time = 30;
    state.weather.kind = 'motes';
  } else if (name === 'title') {
    state.screen = 'title';
    placePlayer(state, 2470, 1930, 'foot', 1, 0, 0);
    state.camera = { x: 2400, y: 1860, zoom: 1.55, angle: 0.15 };
    state.dayT = 0.38;
  }
  return state;
}

export const SHOT_NAMES = ['cover', 'map', 'quest', 'vehicle'];
void TOWERS;
