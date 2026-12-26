// Two ways to cross the continent besides boots: Bramble the shaggy
// land-beast (fast on roads, refuses water) and the Mirror Lake skiff
// (sails ocean, lake and river, needs a shore to step off).
import { DOCK, STABLE, isWalkable, isSailable, isOnRoute, terrainAt } from './world-gen.js';
import { TUNING } from './config.js';
import { dist } from './random.js';

export function createVehicles() {
  return {
    beast: { x: STABLE.x, y: STABLE.y, facing: -1, phase: 0, name: 'Bramble' },
    boat: { x: DOCK.x + 55, y: DOCK.y, facing: 1, phase: 0, name: 'the skiff' },
    // Harbour skiff moored off Brinehaven pier: sails the west sea
    // to Fairy Isle. Boarding either boat makes it the active one.
    harbourBoat: { x: 1705, y: 2660, facing: -1, phase: 0, name: 'the harbour skiff' },
  };
}

export function vehicleSpeed(mode) {
  if (mode === 'beast') return TUNING.beastSpeed;
  if (mode === 'boat') return TUNING.boatSpeed;
  return TUNING.walkSpeed;
}

export function canEnter(mode, x, y) {
  if (mode === 'boat') return isSailable(x, y);
  // Road corridor: foot and beast stay on roads / town plazas /
  // tower grounds; the scenery on both sides is look-only.
  return isWalkable(x, y) && isOnRoute(x, y);
}

export function nearBeast(state) {
  const b = state.vehicles.beast;
  return dist(state.player.x, state.player.y, b.x, b.y) < 105;
}

export function nearBoat(state) {
  const b = state.vehicles.boat;
  return dist(state.player.x, state.player.y, b.x, b.y) < 125;
}

export function nearHarbourBoat(state) {
  const b = state.vehicles.harbourBoat;
  return b && b !== state.vehicles.boat
    && dist(state.player.x, state.player.y, b.x, b.y) < 150;
}

// Find a dry landing spot beside the boat for stepping ashore.
export function findLanding(state) {
  const p = state.player;
  for (let r = 46; r <= 130; r += 14) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 10) {
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      if (isWalkable(x, y) && isOnRoute(x, y)) return { x, y }; // shore, bridge or dock pier
    }
  }
  return null;
}

export function mountBeast(state) {
  state.player.mode = 'beast';
  state.player.x = state.vehicles.beast.x;
  state.player.y = state.vehicles.beast.y;
  state.events.push('mount');
}

export function dismountBeast(state) {
  state.vehicles.beast.x = state.player.x;
  state.vehicles.beast.y = state.player.y;
  state.vehicles.beast.facing = state.player.facing;
  state.player.mode = 'foot';
  state.player.x += 34 * state.player.facing;
  if (!canEnter('foot', state.player.x, state.player.y)) state.player.x -= 68 * state.player.facing;
  if (!canEnter('foot', state.player.x, state.player.y)) state.player.x += 34 * state.player.facing;
  state.events.push('dismount');
}

export function boardBoat(state, which) {
  if (which) state.vehicles.boat = which;
  state.player.mode = 'boat';
  state.player.x = state.vehicles.boat.x;
  state.player.y = state.vehicles.boat.y;
  state.events.push('board');
}

export function leaveBoat(state) {
  const landing = findLanding(state);
  if (!landing) return false;
  state.vehicles.boat.x = state.player.x;
  state.vehicles.boat.y = state.player.y;
  state.player.mode = 'foot';
  state.player.x = landing.x;
  state.player.y = landing.y;
  state.events.push('ashore');
  return true;
}

export function syncVehicleToPlayer(state) {
  const p = state.player;
  if (p.mode === 'beast') {
    state.vehicles.beast.x = p.x; state.vehicles.beast.y = p.y;
    state.vehicles.beast.facing = p.facing;
    state.vehicles.beast.phase = p.phase;
  }
  if (p.mode === 'boat') {
    state.vehicles.boat.x = p.x; state.vehicles.boat.y = p.y;
    state.vehicles.boat.facing = p.facing;
    state.vehicles.boat.phase = p.phase;
  }
}
