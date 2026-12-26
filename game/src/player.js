// The surveyor: weighted movement (acceleration, terrain speed, road
// bonus, stamina sprint), collision against the world's blockers, and
// the one-button interaction that talks, lights, mounts and sails.
import { TOWERS, terrainAt } from './world-gen.js';
import { TUNING } from './config.js';
import { clamp, dist } from './random.js';
import { vehicleSpeed, canEnter, nearBeast, nearBoat, nearHarbourBoat, mountBeast, dismountBeast, boardBoat, leaveBoat, syncVehicleToPlayer } from './vehicle.js';
import { talkToElder, lightTower, showBanner, staminaCap, strideBonus, chooseDialogue } from './quests.js';

export function createPlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0, facing: 1, phase: 0, moving: false,
    mode: 'foot', stamina: 100, exhausted: false, moveTarget: null,
    speedNow: 0, onRoad: false, biome: 'grass',
  };
}

function blockerCollision(state, x, y) {
  if (state.player.mode === 'boat') return false;
  for (const b of state.world.blockers) {
    const rr = b.r + 14;
    if (Math.abs(b.x - x) > rr || Math.abs(b.y - y) > rr) continue;
    if (dist(x, y, b.x, b.y) < rr) return true;
  }
  return false;
}

function collides(state, x, y) {
  if (!canEnter(state.player.mode, x, y)) return true;
  return blockerCollision(state, x, y);
}

export function updatePlayer(state, input, dt) {
  const p = state.player;
  // Movement keys are screen-relative: with the camera rotated, W
  // still walks toward the top of the screen (down the road ahead).
  const a = state.camera.angle || 0;
  let ix = input.x * Math.cos(a) - input.y * Math.sin(a);
  let iy = input.x * Math.sin(a) + input.y * Math.cos(a);
  if ((ix === 0 && iy === 0) && p.moveTarget) {
    const dx = p.moveTarget.x - p.x, dy = p.moveTarget.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 16) p.moveTarget = null;
    else {
      ix = dx / d; iy = dy / d;
      // Click-to-travel steers around whatever blocks the straight line
      // (a tree, a house, the shore) instead of grinding to a halt.
      if (collides(state, p.x + ix * 54, p.y + iy * 54)) {
        for (const turn of [0.85, -0.85, 1.5, -1.5]) {
          const cos = Math.cos(turn), sin = Math.sin(turn);
          const rx = ix * cos - iy * sin, ry = ix * sin + iy * cos;
          if (!collides(state, p.x + rx * 54, p.y + ry * 54)) { ix = rx; iy = ry; break; }
        }
      }
    }
  } else if (ix !== 0 || iy !== 0) {
    p.moveTarget = null;
  }
  const len = Math.hypot(ix, iy);
  if (len > 1) { ix /= len; iy /= len; }

  const terrain = terrainAt(p.x, p.y);
  p.biome = terrain.biome;
  p.onRoad = terrain.onRoad && !terrain.water;

  let top = vehicleSpeed(p.mode) * strideBonus(state);
  // Weather front: land rainstorm slows boots/beast; ocean storm
  // slows the skiff far more and shoves it sideways (drift below),
  // so the buoyed lane must be actively held.
  if (state.weather.storm === 'sea') top *= 0.45;
  else if (state.weather.storm === 'land') top *= p.mode === 'boat' ? 0.62 : 0.75;
  else if (state.weather.squall) top *= p.mode === 'boat' ? 0.62 : 0.8;
  if (p.mode === 'foot') {
    top *= terrain.speed;
    const wantsSprint = input.sprint && len > 0 && !p.exhausted && p.stamina > 1;
    if (wantsSprint) {
      top = TUNING.sprintSpeed * Math.max(terrain.speed, 0.85);
      p.stamina = Math.max(0, p.stamina - TUNING.staminaDrain * dt);
      if (p.stamina <= 0) p.exhausted = true;
    } else {
      p.stamina = Math.min(staminaCap(state), p.stamina + TUNING.staminaRegen * dt);
      if (p.exhausted && p.stamina > 30) p.exhausted = false;
    }
  } else if (p.mode === 'beast') {
    top *= terrain.onRoad ? 1.12 : Math.max(terrain.speed, 0.8);
    p.stamina = Math.min(staminaCap(state), p.stamina + TUNING.staminaRegen * dt);
  }

  // Acceleration gives the surveyor weight; stopping is quicker than starting.
  const accel = p.mode === 'boat' ? 2.2 : 7.5;
  const blend = 1 - Math.exp(-accel * dt);
  p.vx += (ix * top - p.vx) * blend;
  p.vy += (iy * top - p.vy) * blend;
  if (len === 0 && Math.hypot(p.vx, p.vy) < 6) { p.vx = 0; p.vy = 0; }

  if (state.weather.storm === 'sea' && p.mode === 'boat') {
    // Storm drift: gusting cross-wind pushes the skiff off line.
    p.vx += Math.sin(state.time * 0.9) * 46 * dt * 3;
    p.vy += Math.cos(state.time * 0.7) * 38 * dt * 3;
  }
  const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
  // If a dismount or a shove left the surveyor inside a blocker's ring,
  // let them walk out of it instead of freezing in place forever.
  const insideBlocker = blockerCollision(state, p.x, p.y);
  const mayEnter = (x, y) => !collides(state, x, y) || (insideBlocker && canEnter(p.mode, x, y));
  if (mayEnter(nx, p.y)) p.x = nx; else p.vx *= 0.25;
  if (mayEnter(p.x, ny)) p.y = ny; else p.vy *= 0.25;

  p.speedNow = Math.hypot(p.vx, p.vy);
  p.moving = p.speedNow > 24;
  if (Math.abs(p.vx) > 18) p.facing = p.vx > 0 ? 1 : -1;
  if (p.moving) p.phase += dt * (p.mode === 'beast' ? 11 : p.mode === 'boat' ? 3 : 10) * clamp(p.speedNow / 220, 0.5, 1.7);
  syncVehicleToPlayer(state);
}

// What pressing E would do right now, nearest first. The HUD shows it.
export function findInteraction(state) {
  const p = state.player;
  if (p.mode === 'beast') return { kind: 'dismount', label: 'Dismount Bramble' };
  if (p.mode === 'boat') return { kind: 'ashore', label: 'Step ashore' };

  const options = [];
  for (const tower of TOWERS) {
    const d = dist(p.x, p.y, tower.x, tower.y);
    if (d < 118) {
      const lit = state.quest.litTowers.has(tower.id);
      options.push({ kind: 'tower', tower, d: lit ? d : d - 500, label: lit ? `${tower.short} burns bright` : `Light ${tower.name}` }); // quest tower outranks plaza chatter
    }
  }
  for (const npc of state.world.npcs) {
    const raw = dist(p.x, p.y, npc.x, npc.y);
    if (raw < 96) {
      // The quest-critical elder outranks a bystander standing closer
      // while she is the objective, so E never talks to the wrong person.
      const elderQuest = npc.elder
        && (state.quest.stage === 'meet-elder' || state.quest.stage === 'return-home');
      options.push({ kind: 'talk', npc, d: elderQuest ? raw - 1000 : raw, label: `Talk to ${npc.name}` });
    }
  }
  if (nearBeast(state)) {
    options.push({ kind: 'mount', d: dist(p.x, p.y, state.vehicles.beast.x, state.vehicles.beast.y), label: 'Ride Bramble the land-beast' });
  }
  if (nearBoat(state)) {
    options.push({ kind: 'board', boat: state.vehicles.boat, d: dist(p.x, p.y, state.vehicles.boat.x, state.vehicles.boat.y), label: 'Sail the skiff' });
  }
  if (nearHarbourBoat(state)) {
    options.push({ kind: 'board', boat: state.vehicles.harbourBoat, d: dist(p.x, p.y, state.vehicles.harbourBoat.x, state.vehicles.harbourBoat.y), label: 'Sail to Fairy Isle' });
  }
  for (const sign of state.world.signs) {
    const d = dist(p.x, p.y, sign.x, sign.y);
    if (d < 84) options.push({ kind: 'sign', sign, d, label: 'Read the road sign' });
  }
  options.sort((a, b) => a.d - b.d);
  return options[0] || null;
}

export function performInteraction(state) {
  const q = state.quest;
  if (q.dialogue) {
    // E confirms the highlighted visual-novel choice.
    chooseDialogue(state);
    return true;
  }
  const action = findInteraction(state);
  if (!action) return false;
  if (action.kind === 'mount') mountBeast(state);
  else if (action.kind === 'dismount') dismountBeast(state);
  else if (action.kind === 'board') boardBoat(state, action.boat);
  else if (action.kind === 'ashore') {
    if (!leaveBoat(state)) showBanner(state, 'NO SHORE NEAR', 'Sail closer to land to step ashore.', 2.2);
  } else if (action.kind === 'tower') {
    if (lightTower(state, action.tower)) state.events.push('tower');
  } else if (action.kind === 'talk') {
    if (action.npc.elder) talkToElder(state);
    else q.dialogue = { speaker: action.npc.name, npc: action.npc, lines: [action.npc.line], index: 0 };
  } else if (action.kind === 'sign') {
    q.dialogue = { speaker: 'Road sign', kind: 'sign', lines: [action.sign.text], index: 0 };
  }
  return true;
}
