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
    if (dist(state.player.x, state.player.y, npc.x, npc.y) < 360 && inView(view, npc.x, npc.y, 40)) {
      drawLabel(ctx, npc.x, npc.y - 104, npc.name, npc.elder ? '#c39bd3' : '#b9cdc9', 0.82);
    }
  }
  // Speech bubble over whoever is talking: name + line, in-world.
  const dlg = state.quest.dialogue;
  if (dlg) {
    const speaker = state.world.npcs.find((n) => n.name === dlg.speaker)
      || (dlg.speaker === 'Elder Maren' ? { x: 1295, y: 888 } : null);
    if (speaker && inView(view, speaker.x, speaker.y, 320)) {
      const line = dlg.lines[dlg.index] || '';
      const short = line.length > 64 ? `${line.slice(0, 64)}…` : line;
      ctx.save();
      ctx.font = 'bold 17px system-ui, sans-serif';
      const w = Math.max(ctx.measureText(short).width, ctx.measureText(dlg.speaker).width) + 36;
      const bx = speaker.x - w / 2, by = speaker.y - 196;
      ctx.shadowColor = 'rgba(10,24,23,0.45)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
      ctx.fillStyle = 'rgba(241,235,221,0.96)';
      ctx.beginPath(); ctx.roundRect(bx, by, w, 62, 14); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(speaker.x - 10, by + 62); ctx.lineTo(speaker.x + 10, by + 62);
      ctx.lineTo(speaker.x, by + 80); ctx.closePath(); ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#a86f1d';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(dlg.speaker.toUpperCase(), bx + 18, by + 22);
      ctx.fillStyle = '#233f4b';
      ctx.font = 'bold 17px system-ui, sans-serif';
      ctx.fillText(short, bx + 18, by + 46);
      ctx.restore();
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

// Lit towers throw a rotating survey beam and a vertical light pillar;
// two or more lit towers are joined by a pulsing network line — the map
// visibly reconnecting itself. This is also the fast-travel network (T).
function drawTowerBeams(ctx, state) {
  const lit = TOWERS.filter((t) => state.quest.litTowers.has(t.id));
  if (!lit.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < lit.length; i++) {
    for (let j = i + 1; j < lit.length; j++) {
      const a = lit[i], b = lit[j];
      const grad = ctx.createLinearGradient(a.x, a.y - 170, b.x, b.y - 170);
      grad.addColorStop(0, 'rgba(255,205,90,0.34)');
      grad.addColorStop(0.5, 'rgba(255,235,170,0.10)');
      grad.addColorStop(1, 'rgba(255,205,90,0.34)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3.2;
      ctx.setLineDash([22, 26]);
      ctx.lineDashOffset = -state.time * 90;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 170);
      ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - 330, b.x, b.y - 170);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  for (const tower of lit) {
    const fx = tower.x, fy = tower.y - 172;
    const pillar = ctx.createLinearGradient(0, fy - 340, 0, fy);
    pillar.addColorStop(0, 'rgba(255,220,130,0)');
    pillar.addColorStop(1, 'rgba(255,220,130,0.30)');
    ctx.fillStyle = pillar;
    ctx.beginPath();
    ctx.moveTo(fx - 13, fy); ctx.lineTo(fx + 13, fy);
    ctx.lineTo(fx + 42, fy - 340); ctx.lineTo(fx - 42, fy - 340);
    ctx.closePath(); ctx.fill();
    const angle = state.time * 0.55 + tower.x * 0.01;
    const beam = ctx.createLinearGradient(fx, fy, fx + Math.cos(angle) * 520, fy + Math.sin(angle) * 150);
    beam.addColorStop(0, 'rgba(255,230,160,0.28)');
    beam.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(angle - 0.055) * 520, fy + Math.sin(angle - 0.055) * 150);
    ctx.lineTo(fx + Math.cos(angle + 0.055) * 520, fy + Math.sin(angle + 0.055) * 150);
    ctx.closePath(); ctx.fill();
    const glow = ctx.createRadialGradient(fx, fy, 4, fx, fy, 118);
    glow.addColorStop(0, 'rgba(255,240,190,0.55)');
    glow.addColorStop(0.45, 'rgba(209,164,95,0.22)');
    glow.addColorStop(1, 'rgba(209,164,95,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(fx, fy, 118, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}

// A deterministic bird flock crosses the continent; fireflies rise at dusk.
function drawBirdsAndFireflies(ctx, state) {
  ctx.save();
  const dark = 1 - daylight(state.dayT);
  for (let flock = 0; flock < 2; flock++) {
    const t = (state.time * (26 + flock * 9) + flock * 1500) % 3400 - 400;
    const baseY = 240 + flock * 620 + Math.sin(state.time * 0.4 + flock * 2) * 60;
    ctx.strokeStyle = 'rgba(23,50,59,0.72)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const bx = t - Math.abs(i - 4) * 34, by = baseY + Math.abs(i - 4) * 17 + Math.sin(state.time * 6 + i) * 3;
      const flap = Math.sin(state.time * 9 + i * 1.3) * 7;
      ctx.beginPath();
      ctx.moveTo(bx - 13, by - flap);
      ctx.quadraticCurveTo(bx, by + 5, bx + 13, by - flap);
      ctx.stroke();
    }
  }
  if (dark > 0.25) {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 36; i++) { // ambient particle budget: ≤36
      const hx = hash2(i, 7) * 2600, hy = hash2(i, 13) * 1700;
      const x = hx + Math.sin(state.time * 0.9 + i * 2.1) * 26;
      const y = hy + Math.cos(state.time * 0.7 + i * 1.7) * 18;
      const a = (0.25 + 0.75 * Math.abs(Math.sin(state.time * 1.6 + i))) * dark;
      ctx.fillStyle = `rgba(255,236,150,${a * 0.85})`;
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.29); ctx.fill();
    }
  }
  ctx.restore();
}

// Dusk long shadows: at golden hour every tree, house and tower throws
// a long eastward shadow — the orange-teal hero frame's depth cue.
function goldenAmount(state) {
  const sun = Math.sin(state.dayT * Math.PI * 2 - Math.PI / 2);
  return clamp(1 - Math.abs(sun) * 2.2, 0, 1) * (sun > -0.3 ? 1 : 0);
}
function drawLongShadows(ctx, state, view) {
  const g = goldenAmount(state);
  if (g < 0.12) return;
  ctx.save();
  ctx.fillStyle = `rgba(24,44,54,${0.20 * g})`;
  const streak = (x, y, len, wid) => {
    ctx.beginPath();
    ctx.moveTo(x - wid, y);
    ctx.lineTo(x + len, y + len * 0.34);
    ctx.lineTo(x + len, y + len * 0.34 + wid * 1.6);
    ctx.lineTo(x + wid, y + wid * 1.2);
    ctx.closePath(); ctx.fill();
  };
  for (const tree of state.world.trees) {
    if (inView(view, tree.x, tree.y, 60)) streak(tree.x, tree.y + 6, 120 * g + 30, 9);
  }
  for (const house of state.world.houses) {
    if (inView(view, house.x, house.y, 60)) streak(house.x, house.y + 20, 150 * g + 40, 26);
  }
  for (const tower of TOWERS) {
    if (inView(view, tower.x, tower.y, 120)) streak(tower.x, tower.y + 16, 260 * g + 60, 30);
  }
  const p = state.player;
  streak(p.x, p.y + 12, 110 * g + 26, 14);
  ctx.restore();
}

// Sun glitter on open water: short amber dashes that twinkle with time,
// strongest at golden hour — the cover's sparkle path.
function drawWaterGlitter(ctx, state, view) {
  const g = 0.35 + goldenAmount(state) * 0.65;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const hx = hash2(i, 31) * 2600, hy = hash2(i, 47) * 1700;
    if (!inView(view, hx, hy, 20)) continue;
    // only where the continent is water: west sea + Mirror Lake
    const inSea = hx < 300 + 75 * Math.sin(hy * 0.0042 + 1.2);
    const inLake = ((hx - 1960) / 305) ** 2 + ((hy - 1040) / 195) ** 2 < 0.92;
    if (!inSea && !inLake) continue;
    const tw = 0.5 + 0.5 * Math.sin(state.time * 2.6 + i * 1.7);
    ctx.strokeStyle = `rgba(255,196,96,${0.5 * g * tw})`;
    ctx.lineWidth = 2.4;
    const len = 14 + hash2(i, 53) * 26;
    ctx.beginPath(); ctx.moveTo(hx - len / 2, hy); ctx.lineTo(hx + len / 2, hy); ctx.stroke();
  }
  ctx.restore();
}

// Foreground framing: dark pine silhouettes in the lower corners at
// dusk/night give the hero shot its third depth layer.
function drawForegroundFrame(ctx, state) {
  const dark = 1 - daylight(state.dayT);
  if (dark < 0.2) return;
  ctx.save();
  ctx.fillStyle = `rgba(12,30,28,${0.55 * dark})`;
  const pine = (x, baseY, s, flip) => {
    ctx.beginPath();
    ctx.moveTo(x, baseY);
    for (let i = 0; i < 4; i++) {
      const wdt = (86 - i * 17) * s, yy = baseY - i * 62 * s;
      ctx.lineTo(x + flip * wdt, yy - 30 * s);
      ctx.lineTo(x + flip * wdt * 0.35, yy - 44 * s);
    }
    ctx.lineTo(x + flip * 6 * s, baseY - 268 * s);
    ctx.lineTo(x - flip * 10 * s, baseY);
    ctx.closePath(); ctx.fill();
  };
  pine(-16, VIEW_H + 8, 1.25, 1);
  pine(52, VIEW_H + 8, 0.85, 1);
  pine(VIEW_W + 16, VIEW_H + 8, 1.15, -1);
  pine(VIEW_W - 58, VIEW_H + 8, 0.8, -1);
  ctx.restore();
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

// Low fog banks drifting over coast and lake at dawn/dusk: three soft
// salt-white bands, alpha tied to darkness so noon stays clear.
function drawFog(ctx, state, view) {
  const dark = 1 - daylight(state.dayT);
  if (dark < 0.18) return;
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const fy = view.y0 + (view.y1 - view.y0) * (0.22 + i * 0.3)
      + Math.sin(state.time * 0.12 + i * 2.1) * 26;
    const fx = (view.x0 + view.x1) / 2 + Math.sin(state.time * 0.07 + i * 1.7) * 180;
    const grad = ctx.createRadialGradient(fx, fy, 30, fx, fy, 620);
    grad.addColorStop(0, `rgba(241,235,221,${0.16 * dark})`);
    grad.addColorStop(1, 'rgba(241,235,221,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(fx, fy, 620, 92, 0, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}

function drawWeather(ctx, state) {
  const kind = state.weather.kind;
  ctx.save();
  for (const drop of state.weather.drops.slice(0, 36)) { // particle budget ≤36
    const speed = kind === 'rain' ? 330 : kind === 'snow' ? 26 : kind === 'sand' ? 90 : 38;
    const x = ((drop.x * VIEW_W + state.time * speed * drop.s + Math.sin(state.time + drop.drift) * 22) % (VIEW_W + 40)) - 20;
    const y = ((drop.y * VIEW_H + state.time * speed * 0.72 * drop.s) % (VIEW_H + 40)) - 20;
    if (kind === 'rain') {
      ctx.strokeStyle = 'rgba(190,225,245,0.62)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7 * drop.s, y + 22 * drop.s); ctx.stroke();
    } else if (kind === 'snow') {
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
    ctx.fillStyle = `rgba(14,24,62,${dark * 0.80})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  // golden wash near dawn and dusk
  const sun = Math.sin(state.dayT * Math.PI * 2 - Math.PI / 2);
  const golden = clamp(1 - Math.abs(sun) * 2.6, 0, 1) * (sun > -0.25 ? 1 : 0);
  if (golden > 0.03) {
    // orange-teal split: warm wash overall, teal shade in the east
    ctx.fillStyle = `rgba(255,138,42,${golden * 0.30})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const teal = ctx.createLinearGradient(VIEW_W * 0.35, 0, VIEW_W, 0);
    teal.addColorStop(0, 'rgba(18,74,84,0)');
    teal.addColorStop(1, `rgba(18,74,84,${golden * 0.30})`);
    ctx.fillStyle = teal;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // low sun glow bleeding in from the west edge
    const sunGlow = ctx.createRadialGradient(0, VIEW_H * 0.42, 40, 0, VIEW_H * 0.42, VIEW_W * 0.72);
    sunGlow.addColorStop(0, `rgba(255,196,96,${golden * 0.42})`);
    sunGlow.addColorStop(1, 'rgba(255,196,96,0)');
    ctx.fillStyle = sunGlow;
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
  drawWaterGlitter(ctx, state, view);
  drawLongShadows(ctx, state, view);
  if (state.screen !== 'title') drawRouteLine(ctx, state);
  for (const item of collectDrawables(state, view)) item.draw(ctx);
  drawTowerBeams(ctx, state);
  drawBirdsAndFireflies(ctx, state);
  for (const burst of state.bursts) drawBurst(ctx, burst);
  drawFog(ctx, state, view);
  drawLabels(ctx, state, view);
  drawClouds(ctx, state, view);
  ctx.restore();

  drawDayTint(ctx, state);
  drawForegroundFrame(ctx, state);
  drawWeather(ctx, state);
  drawHud(ctx, state, VIEW_W, VIEW_H);
  void hash2;
}
