// The surveyor: weighted movement (acceleration, terrain speed, road
// bonus, stamina sprint), collision against the world's blockers, and
// the one-button interaction that talks, lights, mounts and sails.
import { TOWERS, terrainAt, REEFS, SEA_ROUTE, seaRouteDistance, biomeAt, nearestRoadPoint, nearestPolylinePoint, roadDistance } from './world-gen.js';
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
  const manualHelm = input.x !== 0 || input.y !== 0;
  let ix = input.x * Math.cos(a) - input.y * Math.sin(a);
  let iy = input.x * Math.sin(a) + input.y * Math.cos(a);
  if ((ix === 0 && iy === 0) && p.moveTarget) {
    const dx = p.moveTarget.x - p.x, dy = p.moveTarget.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 16) p.moveTarget = null;
    else {
      ix = dx / d; iy = dy / d;
      // Auto-steer round reefs (boat) and road obstacles / blockers
      // (foot, beast): repulsion bends the click-to-move heading so
      // it weaves past instead of grinding to a halt. Manual sailing
      // gets no such help — that is where capsize lives.
      const hazards = p.mode === 'boat'
        ? REEFS.map((r) => ({ x: r.x, y: r.y, rad: r.r + 95, w: 1.5 }))
        : [];
      for (const hz of hazards) {
        const hd = dist(p.x, p.y, hz.x, hz.y);
        if (hd > 1 && hd < hz.rad) {
          const w = ((hz.rad - hd) / hz.rad) * hz.w;
          ix += ((p.x - hz.x) / hd) * w;
          iy += ((p.y - hz.y) / hd) * w;
        }
      }
      const il = Math.hypot(ix, iy) || 1; ix /= il; iy /= il;
      // Click-to-travel hugs the road / buoyed lane: blend the
      // heading back toward the centreline when straying, so
      // steering round obstacles never traps you at the corridor
      // edge or off-lane in storm water.
      if (d > 130) {
        const anchor = p.mode === 'boat' && biomeAt(p.x, p.y) === 'ocean'
          ? nearestPolylinePoint(p.x, p.y, SEA_ROUTE)
          : p.mode !== 'boat' && roadDistance(p.moveTarget.x, p.moveTarget.y) < 80 ? nearestRoadPoint(p.x, p.y) : null;
        if (anchor && anchor.d > 70) {
          const w = Math.min(0.85, (anchor.d - 70) / 70);
          ix = ix * (1 - w) + ((anchor.x - p.x) / anchor.d) * w;
          iy = iy * (1 - w) + ((anchor.y - p.y) / anchor.d) * w;
          const al = Math.hypot(ix, iy) || 1; ix /= al; iy /= al;
        }
      }
      // Click-to-travel steers around whatever blocks the straight line
      // (a tree, a house, the shore) instead of grinding to a halt.
      if (collides(state, p.x + ix * 54, p.y + iy * 54)) {
        let escaped = false;
        for (const probe of [54, 30]) {
          for (const turn of [0.45, -0.45, 0.85, -0.85, 1.25, -1.25, 1.7, -1.7, 2.3, -2.3]) {
            const cos = Math.cos(turn), sin = Math.sin(turn);
            const rx = ix * cos - iy * sin, ry = ix * sin + iy * cos;
            if (!collides(state, p.x + rx * probe, p.y + ry * probe)) {
              ix = rx; iy = ry; escaped = true; break;
            }
          }
          if (escaped) break;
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
  const preSpeed = Math.hypot(p.vx, p.vy);
  const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
  // If a dismount or a shove left the surveyor inside a blocker's ring,
  // let them walk out of it instead of freezing in place forever.
  const insideBlocker = blockerCollision(state, p.x, p.y);
  const mayEnter = (x, y) => !collides(state, x, y) || (insideBlocker && canEnter(p.mode, x, y));
  if (mayEnter(nx, p.y)) p.x = nx; else p.vx *= 0.25;
  if (mayEnter(p.x, ny)) p.y = ny; else p.vy *= 0.25;

  // Sailing difficulty (zhi: 撞礁风暴翻船失败回港口重来): striking
  // a reef at speed capsizes outright; in an ocean storm, straying
  // off the buoyed lane (or hugging a reef) fills the capsize-risk
  // meter. Capsizing washes you back to Brinehaven harbour to retry
  // — quest progress is kept, the crossing is not.
  if (p.mode === 'boat' && biomeAt(p.x, p.y) === 'ocean') {
    const reefD = Math.min(...REEFS.map((r) => dist(p.x, p.y, r.x, r.y) - r.r));
    let capsize = null;
    if (reefD < 16 && preSpeed > 110 && manualHelm) capsize = 'Struck a reef at speed.'; // manual helm only; click-to-sail auto-steers
    state.sailRisk = state.sailRisk || 0;
    if (state.weather.storm === 'sea' && (seaRouteDistance(p.x, p.y) > 92 || reefD < 55)) {
      state.sailRisk = Math.min(1, state.sailRisk + dt * 0.34);
      if (state.sailRisk >= 1) capsize = 'The ocean storm took the skiff.';
    } else {
      state.sailRisk = Math.max(0, state.sailRisk - dt * 0.25);
    }
    if (capsize) {
      state.sailRisk = 0;
      state.vehicles.harbourBoat.x = 1705; state.vehicles.harbourBoat.y = 2660;
      state.vehicles.boat = state.vehicles.harbourBoat;
      p.mode = 'foot'; p.x = 1780; p.y = 2660; p.vx = 0; p.vy = 0;
      p.moveTarget = null; p.facing = -1; p.stamina = Math.max(p.stamina, 60);
      state.camera.x = p.x; state.camera.y = p.y;
      state.bursts.push({ x: 1705, y: 2600, t: 0, color: '#9ADBE8' });
      showBanner(state, 'CAPSIZED 翻船', `${capsize} Washed back to Brinehaven harbour — sail the lane again.`, 5, 'FAILED CROSSING');
      state.events.push('capsize');
    }
  } else if (state.sailRisk) {
    state.sailRisk = Math.max(0, state.sailRisk - dt * 0.4);
  }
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
        && (state.quest.stage === 'meet-elder' || state.quest.stage === 'sail-fairy-isle');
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
