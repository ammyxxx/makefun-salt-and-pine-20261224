// Scene composition: terrain, route line, depth-sorted entities,
// name labels, drifting clouds, weather, and the day/night tint.
// Pure Canvas2D with no DOM access, so Node can render the very same
// frames for screenshots.
import { VIEW_W, VIEW_H } from './config.js';
import { TOWNS, TOWERS, LANDMARKS, DOCK } from './world-gen.js';
import { drawTerrain, drawRiver, drawRoads, drawBridges, drawDock } from './terrain.js';
import {
  drawTree, drawRock, drawMountain, drawHouse, drawTower, drawLandmarkProp,
  drawCrystal, drawLamp, drawSign, drawSurveyor, drawNpc, drawBeast,
  drawBoat, drawAnimal, drawLabel, drawBurst,
} from './entities.js';
import { drawHud } from './render-hud.js';
import { currentObjective } from './quests.js';
import { daylight } from './state.js';
import { clamp, dist, hash2 } from './random.js';

function viewRect(state) {
  const zoom = state.camera.zoom;
  const halfW = VIEW_W / zoom / 2, halfH = VIEW_H / zoom / 2;
  return {
    x0: state.camera.x - halfW, x1: state.camera.x + halfW,
    y0: state.camera.y - halfH, y1: state.camera.y + halfH,
  };
}

function inView(view, x, y, pad = 180) {
  return x > view.x0 - pad && x < view.x1 + pad && y > view.y0 - pad && y < view.y1 + pad;
}

function drawRouteLine(ctx, state) {
  const obj = currentObjective(state);
  if (obj.kind === 'done') return;
  const p = state.player;
  ctx.save();
  ctx.strokeStyle = 'rgba(242,179,61,0.9)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.setLineDash([16, 15]);
  ctx.lineDashOffset = -state.time * 46;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y + 6);
  ctx.lineTo(obj.x, obj.y + 6);
  ctx.stroke();
  ctx.setLineDash([]);
  const pulse = 1 + Math.sin(state.time * 4) * 0.18;
  ctx.strokeStyle = '#f2b33d';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(obj.x, obj.y + 10, 44 * pulse, 17 * pulse, 0, 0, 6.29); ctx.stroke();
  ctx.fillStyle = '#f2b33d';
  ctx.beginPath();
  ctx.moveTo(obj.x, obj.y - 86 + Math.sin(state.time * 3) * 6);
  ctx.lineTo(obj.x + 13, obj.y - 112 + Math.sin(state.time * 3) * 6);
  ctx.lineTo(obj.x - 13, obj.y - 112 + Math.sin(state.time * 3) * 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function collectDrawables(state, view) {
  const items = [];
  const add = (y, draw) => items.push({ y, draw });
  const w = state.world;
  const dark = 1 - daylight(state.dayT);
  for (const m of w.mountains) if (inView(view, m.x, m.y, 260)) add(m.y + m.s * 0.4, (ctx) => drawMountain(ctx, m));
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lake') continue;
    if (inView(view, lm.x, lm.y, 300)) add(lm.y + 16, (ctx) => drawLandmarkProp(ctx, lm, state.time));
  }
  for (const house of w.houses) if (inView(view, house.x, house.y)) add(house.y + 22, (ctx) => drawHouse(ctx, house, state.time));
  for (const tree of w.trees) if (inView(view, tree.x, tree.y)) add(tree.y + 4, (ctx) => drawTree(ctx, tree, state.time));
  for (const rock of w.rocks) if (inView(view, rock.x, rock.y)) add(rock.y + 6, (ctx) => drawRock(ctx, rock));
  for (const crystal of w.crystals) {
    if (!crystal.taken && inView(view, crystal.x, crystal.y)) {
      add(crystal.y + 8, (ctx) => drawCrystal(ctx, crystal, state.time));
    }
  }
  for (const sign of w.signs) if (inView(view, sign.x, sign.y)) add(sign.y + 4, (ctx) => drawSign(ctx, sign));
  for (const lamp of w.lamps) if (inView(view, lamp.x, lamp.y)) add(lamp.y + 2, (ctx) => drawLamp(ctx, lamp, state.time, dark));
  for (const tower of TOWERS) {
    if (inView(view, tower.x, tower.y, 320)) {
      add(tower.y + 18, (ctx) => drawTower(ctx, tower, state.quest.litTowers.has(tower.id), state.time));
    }
  }
  for (const animal of w.animals) if (inView(view, animal.x, animal.y)) add(animal.y + 4, (ctx) => drawAnimal(ctx, animal, state.time));
  for (const npc of w.npcs) if (inView(view, npc.x, npc.y)) add(npc.y + 4, (ctx) => drawNpc(ctx, npc));
  const p = state.player;
  if (p.mode !== 'beast') {
    const beast = state.vehicles.beast;
    if (inView(view, beast.x, beast.y)) add(beast.y + 8, (ctx) => drawBeast(ctx, beast, false, state.time));
  }
  if (p.mode !== 'boat') {
    const boat = state.vehicles.boat;
    if (inView(view, boat.x, boat.y)) add(boat.y + 10, (ctx) => drawBoat(ctx, boat, false, state.time));
  }
  add(p.y + 10, (ctx) => {
    if (p.mode === 'beast') drawBeast(ctx, state.vehicles.beast, true, state.time);
    else if (p.mode === 'boat') drawBoat(ctx, state.vehicles.boat, true, state.time);
    else drawSurveyor(ctx, p, state.time);
  });
  items.sort((a, b) => a.y - b.y);
  return items;
}

function drawDecor(ctx, state, view) {
  for (const d of state.world.decor) {
    if (!inView(view, d.x, d.y, 40)) continue;
    if (d.biome === 'meadow' || d.biome === 'grass') {
      ctx.fillStyle = ['#f6d365', '#f2a7c3', '#ffffff', '#c39bd3'][Math.floor(d.seed * 4) % 4];
      ctx.beginPath(); ctx.arc(d.x, d.y, 3.4, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#f2b33d';
      ctx.beginPath(); ctx.arc(d.x, d.y, 1.5, 0, 6.29); ctx.fill();
    } else if (d.biome === 'desert' && d.seed > 0.72) {
      ctx.strokeStyle = '#7a9a4d'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath(); ctx.moveTo(d.x, d.y);
        ctx.quadraticCurveTo(d.x + i * 7, d.y - 14, d.x + i * 12, d.y - 22);
        ctx.stroke();
      }
    } else if (d.biome === 'beach' || d.biome === 'shore') {
      ctx.fillStyle = '#f2a7c3';
      ctx.beginPath(); ctx.ellipse(d.x, d.y, 5, 3.6, d.seed * 3, 0, 6.29); ctx.fill();
    }
  }
}

function drawLabels(ctx, state, view) {
  for (const town of TOWNS) {
    if (inView(view, town.x, town.y, 60)) {
      drawLabel(ctx, town.x, town.y - 128, town.name, '#f2b33d', 1.12);
    }
  }
  for (const tower of TOWERS) {
    if (inView(view, tower.x, tower.y, 60)) {
      const lit = state.quest.litTowers.has(tower.id);
      drawLabel(ctx, tower.x, tower.y - 228, `${tower.short}${lit ? ' ✦ LIT' : ''}`, tower.banner, 1.05);
    }
  }
  for (const lm of LANDMARKS) {
    const near = dist(state.player.x, state.player.y, lm.x, lm.y) < 620;
    if (near && inView(view, lm.x, lm.y, 60)) {
      drawLabel(ctx, lm.x, lm.y - (lm.kind === 'lighthouse' ? 196 : lm.kind === 'peak' ? 210 : 132), lm.name, '#7fe3dc', 0.95);
    }
  }
  for (const npc of state.world.npcs) {
    if (dist(state.player.x, state.player.y, npc.x, npc.y) < 200 && inView(view, npc.x, npc.y, 40)) {
      drawLabel(ctx, npc.x, npc.y - 104, npc.name, npc.elder ? '#c39bd3' : '#b9cdc9', 0.82);
    }
  }
  const beast = state.vehicles.beast;
  if (state.player.mode !== 'beast' && dist(state.player.x, state.player.y, beast.x, beast.y) < 420) {
    drawLabel(ctx, beast.x, beast.y - 128, 'Bramble', '#c8452c', 0.9);
  }
  const boat = state.vehicles.boat;
  if (state.player.mode !== 'boat' && dist(state.player.x, state.player.y, boat.x, boat.y) < 460) {
    drawLabel(ctx, boat.x, boat.y - 148, 'Survey Skiff', '#5aa7d6', 0.9);
  }
}

function drawClouds(ctx, state, view) {
  for (const cloud of state.clouds) {
    if (!inView(view, cloud.x, cloud.y, 420)) continue;
    ctx.fillStyle = 'rgba(24,54,48,0.09)';
    ctx.beginPath();
    ctx.ellipse(cloud.x + 70, cloud.y + 96, 150 * cloud.s, 42 * cloud.s, 0, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    for (const [dx, dy, r] of [[0, 0, 62], [-58, 12, 44], [58, 10, 48], [8, -24, 46]]) {
      ctx.beginPath();
      ctx.ellipse(cloud.x + dx * cloud.s, cloud.y + dy * cloud.s, r * cloud.s, r * 0.52 * cloud.s, 0, 0, 6.29);
      ctx.fill();
    }
  }
}

function drawWeather(ctx, state) {
  const kind = state.weather.kind;
  ctx.save();
  for (const drop of state.weather.drops) {
    const speed = kind === 'snow' ? 26 : kind === 'sand' ? 90 : 38;
    const x = ((drop.x * VIEW_W + state.time * speed * drop.s + Math.sin(state.time + drop.drift) * 22) % (VIEW_W + 40)) - 20;
    const y = ((drop.y * VIEW_H + state.time * speed * 0.72 * drop.s) % (VIEW_H + 40)) - 20;
    if (kind === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(x, y, 2.6 * drop.s, 0, 6.29); ctx.fill();
    } else if (kind === 'petals') {
      ctx.fillStyle = 'rgba(255,214,228,0.85)';
      ctx.save(); ctx.translate(x, y); ctx.rotate(state.time * 2 + drop.drift);
      ctx.beginPath(); ctx.ellipse(0, 0, 5 * drop.s, 2.8 * drop.s, 0, 0, 6.29); ctx.fill();
      ctx.restore();
    } else if (kind === 'sand') {
      ctx.strokeStyle = 'rgba(232,196,130,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 16 * drop.s, y + 3); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,246,200,0.5)';
      ctx.beginPath(); ctx.arc(x, y, 1.9 * drop.s, 0, 6.29); ctx.fill();
    }
  }
  ctx.restore();
}

function drawDayTint(ctx, state) {
  const light = daylight(state.dayT);
  const dark = clamp(1 - light, 0, 0.72);
  if (dark > 0.02) {
    ctx.fillStyle = `rgba(18,28,66,${dark * 0.62})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // golden wash near dawn and dusk
  const sun = Math.sin(state.dayT * Math.PI * 2 - Math.PI / 2);
  const golden = clamp(1 - Math.abs(sun) * 2.6, 0, 1) * (sun > -0.25 ? 1 : 0);
  if (golden > 0.03) {
    ctx.fillStyle = `rgba(255,154,60,${golden * 0.14})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  const vignette = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.52, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.98);
  vignette.addColorStop(0, 'rgba(10,30,38,0)');
  vignette.addColorStop(1, 'rgba(10,30,38,0.26)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export function renderScene(ctx, state) {
  const view = viewRect(state);
  ctx.save();
  ctx.fillStyle = '#2e7fa8';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  drawTerrain(ctx, view, state.time);
  drawRiver(ctx, state.time);
  drawRoads(ctx);
  drawBridges(ctx, state.world.bridges);
  drawDock(ctx, DOCK);
  drawDecor(ctx, state, view);
  if (state.screen !== 'title') drawRouteLine(ctx, state);
  for (const item of collectDrawables(state, view)) item.draw(ctx);
  for (const burst of state.bursts) drawBurst(ctx, burst);
  drawLabels(ctx, state, view);
  drawClouds(ctx, state, view);
  ctx.restore();

  drawDayTint(ctx, state);
  drawWeather(ctx, state);
  drawHud(ctx, state, VIEW_W, VIEW_H);
  void hash2;
}
