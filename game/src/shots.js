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
    // Galloping the coast road: ocean, lighthouse, two towns, forest,
    // windmill, Saltspire ahead and the river bridge beyond.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 7, ['lighthouse', 'windmill', 'giantpine']);
    placePlayer(state, 978, 1002, 'beast', 1, 430, -60);
    state.camera = { x: 942, y: 806, zoom: 0.72 };
    state.dayT = 0.66;
    state.weather.kind = 'petals';
  } else if (name === 'map') {
    setQuestProgress(state, ['brinewatch', 'pinewatch', 'saltspire'], 11,
      ['lighthouse', 'windmill', 'giantpine', 'mirrorlake', 'crystalcave']);
    placePlayer(state, 1512, 888, 'foot', 1, 0, 0);
    state.camera = { x: 1512, y: 888, zoom: 0.86 };
    state.dayT = 0.42;
    state.mapOpen = true;
  } else if (name === 'quest') {
    // The moment Pinewatch catches fire, deep in the pine forest.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 5, ['giantpine', 'lighthouse']);
    placePlayer(state, 735, 430, 'foot', 1, 0, 0);
    state.camera = { x: 800, y: 362, zoom: 0.85 };
    state.dayT = 0.74;
    state.weather.kind = 'petals';
    const tower = TOWERS.find((t) => t.id === 'pinewatch');
    state.bursts.push({ x: tower.x, y: tower.y - 158, t: 0.45, color: tower.banner });
    state.quest.banner = {
      title: 'PINEWATCH LIT',
      sub: '2/5 burning — beam network open (T). Saltspire is next.',
      until: state.time + 3,
    };
    const ivo = state.world.npcs.find((n) => n.name === 'Ivo');
    if (ivo) { ivo.x = 918; ivo.y = 492; ivo.facing = -1; }
  } else if (name === 'vehicle') {
    // Sailing Mirror Lake at golden hour toward Dunewatch.
    setQuestProgress(state, ['pinewatch', 'saltspire', 'frostwatch'], 13,
      ['mirrorlake', 'crystalcave', 'crownpeak', 'windmill']);
    placePlayer(state, 1945, 1015, 'boat', 1, 330, 40);
    state.camera = { x: 1935, y: 900, zoom: 0.88 };
    state.dayT = 0.7;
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
