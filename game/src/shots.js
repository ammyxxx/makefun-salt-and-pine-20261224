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
    // Staged cover (GPT five-round): rider lower-left on the coast road,
    // Saltspire upper-right on the horizon line, sea at the left edge,
    // golden hour. Beam arcs from the two lit towers cross the frame.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 7, ['lighthouse', 'windmill', 'giantpine']);
    placePlayer(state, 700, 1020, 'beast', 1, 430, -60);
    state.camera = { x: 945, y: 805, zoom: 0.72 };
    state.dayT = 0.68;
    state.weather.kind = 'petals';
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
    // Night contrast shot: Pinewatch catches fire after dark, fog and
    // fireflies up, three-layer banner stating the world rule.
    setQuestProgress(state, ['brinewatch', 'pinewatch'], 5, ['giantpine', 'lighthouse']);
    placePlayer(state, 735, 430, 'foot', 1, 0, 0);
    state.camera = { x: 800, y: 408, zoom: 0.85 };
    state.dayT = 0.82;
    state.weather.kind = 'motes';
    const tower = TOWERS.find((t) => t.id === 'pinewatch');
    state.bursts.push({ x: tower.x, y: tower.y - 158, t: 0.45, color: tower.banner });
    state.quest.banner = {
      kicker: 'BEAM NETWORK OPEN',
      title: 'PINEWATCH LIT',
      sub: '02/05 burning — T rides the beam. Saltspire next.',
      until: state.time + 3,
    };
    const ivo = state.world.npcs.find((n) => n.name === 'Ivo');
    if (ivo) { ivo.x = 918; ivo.y = 492; ivo.facing = -1; }
  } else if (name === 'vehicle') {
    // Sailing Mirror Lake at golden hour: water fills ~55% of frame,
    // Dunewatch far tower in frame lower-right, route line to it.
    setQuestProgress(state, ['pinewatch', 'saltspire', 'frostwatch'], 13,
      ['mirrorlake', 'crystalcave', 'crownpeak', 'windmill']);
    placePlayer(state, 1980, 1120, 'boat', 1, 330, 40);
    state.camera = { x: 2020, y: 1120, zoom: 0.85 };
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
