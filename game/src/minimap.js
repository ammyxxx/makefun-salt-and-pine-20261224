// The surveyor's chart: a corner minimap that always matches the world
// (same biome function, same roads) and the full parchment map on M.
import { WORLD, TOWNS, TOWERS, LANDMARKS, ROADS, RIVERS, CRYSTAL_TOTAL, biomeAt } from './world-gen.js';
import { currentObjective, surveyPercent } from './quests.js';
import { FONT_TITLE, FONT_BODY, PALETTE } from './config.js';
import { hash2 } from './random.js';

// Rice-paper chart palette (Gemini image review): the old shades
// were screen-saturated; these are pigment-on-rice-paper tones —
// muted teal water, washed greens, ochre dunes — three
// deterministic shades per biome for hillshade-like texture.
const MAP_SHADES = {
  ocean: ['#5E8B8A', '#6C9A97', '#7DA9A4'], lake: ['#7FA8A4', '#8FB5AF', '#A3C2BA'],
  river: ['#7FA8A4', '#8FB5AF', '#A3C2BA'], beach: ['#EFE3C2', '#F4EAD0', '#F8F1DC'],
  shore: ['#E3D2A4', '#EAD9B2', '#F0E2C0'], grass: ['#8AA468', '#97B075', '#A6BC86'],
  meadow: ['#D3BE72', '#DEC98A', '#E8D69E'], forest: ['#3E5C46', '#48684F', '#54755A'],
  desert: ['#D9A05E', '#E2AE6E', '#EBBC82'], snow: ['#E4E7DA', '#EDEFE2', '#F5F6EC'],
};
const WATER = new Set(['ocean', 'lake', 'river']);

// The continent never changes, so its biome grid is sampled once
// (finer than before: step 30 big map / 52 minimap) and, in the
// browser, painted once into an offscreen canvas. Per frame the
// minimap is then a single drawImage plus markers — the old code
// repainted ~3,800 biome rects every frame.
const gridCache = new Map();
function continentGrid(step) {
  if (gridCache.has(step)) return gridCache.get(step);
  const cols = Math.ceil(WORLD.w / step), rows = Math.ceil(WORLD.h / step);
  const cells = new Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      cells[j * cols + i] = biomeAt(i * step + step / 2, j * step + step / 2);
    }
  }
  const grid = { step, cols, rows, cells };
  gridCache.set(step, grid);
  return grid;
}

function paintContinentRaw(ctx, x, y, w, h, step) {
  const sx = w / WORLD.w, sy = h / WORLD.h;
  const { cols, rows, cells } = continentGrid(step);
  const cw = step * sx + 1, ch = step * sy + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const biome = cells[j * cols + i];
      const shades = MAP_SHADES[biome] || MAP_SHADES.grass;
      // Deterministic shade + a soft north-west light falloff.
      const k = Math.min(2, Math.floor(hash2(i, j, 41) * 2.4 + (i / cols) * 0.35));
      ctx.fillStyle = shades[k];
      ctx.fillRect(x + i * step * sx, y + j * step * sy, cw, ch);
    }
  }
  // Coastline: pale surf edge wherever land meets water.
  ctx.strokeStyle = 'rgba(255,250,232,0.85)';
  ctx.lineWidth = Math.max(1.2, w * 0.0022);
  ctx.beginPath();
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (WATER.has(cells[j * cols + i])) continue;
      const px = x + i * step * sx, py = y + j * step * sy;
      if (i > 0 && WATER.has(cells[j * cols + i - 1])) { ctx.moveTo(px, py); ctx.lineTo(px, py + ch); }
      if (j > 0 && WATER.has(cells[(j - 1) * cols + i])) { ctx.moveTo(px, py); ctx.lineTo(px + cw, py); }
      if (i < cols - 1 && WATER.has(cells[j * cols + i + 1])) { ctx.moveTo(px + cw, py); ctx.lineTo(px + cw, py + ch); }
      if (j < rows - 1 && WATER.has(cells[(j + 1) * cols + i])) { ctx.moveTo(px, py + ch); ctx.lineTo(px + cw, py + ch); }
    }
  }
  ctx.stroke();
  // Faint graticule every 650 world units, like a survey chart.
  ctx.strokeStyle = 'rgba(255,252,240,0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 650; gx < WORLD.w; gx += 650) { ctx.moveTo(x + gx * sx, y); ctx.lineTo(x + gx * sx, y + h); }
  for (let gy = 650; gy < WORLD.h; gy += 650) { ctx.moveTo(x, y + gy * sy); ctx.lineTo(x + w, y + gy * sy); }
  ctx.stroke();
  const line = (pts, width, style, dash) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const cx = x + px * sx, cy = y + py * sy;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke(); ctx.setLineDash([]);
  };
  // Rivers: ink-teal channel under a pale surface line, pigment
  // weights rather than screen cyan.
  for (const river of RIVERS) line(river, Math.max(4, w * 0.016), '#4E7D7A');
  for (const river of RIVERS) line(river, Math.max(2.4, w * 0.009), '#93B8B0');
  // Roads: umber casing, rice-pale surface, dashed centre line —
  // the route network reads at a glance over every biome.
  for (const road of ROADS) line(road, Math.max(3.4, w * 0.0105), '#8A6238');
  for (const road of ROADS) line(road, Math.max(2.4, w * 0.0075), '#EFE0B4');
  if (w > 420) for (const road of ROADS) line(road, 1.4, 'rgba(138,98,56,0.75)', [6, 7]);
  // Rice-paper finish: warm wash, deterministic fibre speckle and
  // a soft vignette so the chart reads as pigment soaked into
  // paper, not flat vector colour. Fibres are hash-placed, so the
  // cached chart and the headless screenshot agree exactly.
  ctx.fillStyle = 'rgba(246,239,216,0.16)';
  ctx.fillRect(x, y, w, h);
  const fibres = Math.round(w * h / 260);
  for (let i = 0; i < fibres; i++) {
    const fx = x + hash2(i, 7, 311) * w;
    const fy = y + hash2(i, 13, 317) * h;
    const len = 2 + hash2(i, 19, 331) * 5;
    const ang = hash2(i, 23, 337) * Math.PI;
    ctx.strokeStyle = hash2(i, 29, 347) > 0.5
      ? 'rgba(122,96,52,0.10)' : 'rgba(255,252,240,0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    ctx.stroke();
  }
  const vg = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.42,
    x + w / 2, y + h / 2, Math.max(w, h) * 0.72);
  vg.addColorStop(0, 'rgba(90,60,20,0)');
  vg.addColorStop(1, 'rgba(90,60,20,0.20)');
  ctx.fillStyle = vg; ctx.fillRect(x, y, w, h);
  return { sx, sy };
}

const chartCache = new Map();
function makeChartCanvas(w, h) {
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
    }
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  } catch { /* headless screenshot path paints directly */ }
  return null;
}

function paintContinent(ctx, x, y, w, h, step) {
  const key = `${w}x${h}x${step}`;
  let chart = chartCache.get(key);
  if (chart === undefined) {
    chart = makeChartCanvas(w, h);
    if (chart) paintContinentRaw(chart.getContext('2d'), 0, 0, w, h, step);
    chartCache.set(key, chart);
  }
  if (chart) {
    ctx.drawImage(chart, x, y);
    return { sx: w / WORLD.w, sy: h / WORLD.h };
  }
  return paintContinentRaw(ctx, x, y, w, h, step);
}

// Unexplored fog (critique pass): the chart used to show the whole
// continent in full colour, so nothing read as discovery. Land far
// from the surveyor, lit towers, found landmarks and visited towns
// now sits under a grey-parchment fog; markers and the route are
// painted over it, so the goal still pops through the unknown.
function paintFog(ctx, state, x, y, w, h, strength = 1) {
  const sx = w / WORLD.w, sy = h / WORLD.h;
  const anchors = [[state.player.x, state.player.y, 520]];
  for (const t of TOWERS) if (state.quest.litTowers.has(t.id)) anchors.push([t.x, t.y, 660]);
  for (const lm of LANDMARKS) if (state.quest.discovered.has(lm.id)) anchors.push([lm.x, lm.y, 430]);
  for (const town of TOWNS) {
    if (state.quest.visitedRegions?.has(`town:${town.id}`)) anchors.push([town.x, town.y, 550]);
  }
  const cell = Math.max(14, w / 34);
  for (let py = y; py < y + h; py += cell) {
    for (let px = x; px < x + w; px += cell) {
      const wx = (px + cell / 2 - x) / sx, wy = (py + cell / 2 - y) / sy;
      let clear = 0;
      for (const [ax, ay, r] of anchors) {
        clear = Math.max(clear, 1 - Math.hypot(wx - ax, wy - ay) / r);
      }
      const fog = Math.min(1, Math.max(0, 0.38 - clear) / 0.5);
      if (fog <= 0.02) continue;
      const wobble = 0.88 + hash2(Math.round(px / cell), Math.round(py / cell), 401) * 0.24;
      ctx.fillStyle = `rgba(140,152,146,${(0.8 * fog * strength * wobble).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px + cell / 2, py + cell / 2, cell * 0.78, cell * 0.62, 0, 0, 6.29);
      ctx.fill();
    }
  }
}

function towerMarker(ctx, cx, cy, lit, r) {
  if (lit) {
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 3.2);
    glow.addColorStop(0, 'rgba(255,205,110,0.55)');
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, r * 3.2, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = lit ? '#f2b33d' : '#5d6b72';
  ctx.strokeStyle = '#17323b'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.5);
  ctx.lineTo(cx + r, cy + r);
  ctx.lineTo(cx - r, cy + r);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  if (lit) {
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.4, r * 0.42, 0, 6.29); ctx.fill();
  }
}

function playerArrow(ctx, cx, cy, facing, r, state) {
  // Arrow + view wedge rotate with the camera: the minimap always
  // shows which way the surveyor is looking (screen-up direction).
  const camAngle = state?.camera?.angle || 0;
  const look = camAngle - Math.PI / 2; // world direction of screen-up
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(242,179,61,0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r * 3.1, look - 0.62, look + 0.62);
  ctx.closePath(); ctx.fill();
  const heading = state?.player?.moving
    ? Math.atan2(state.player.vy, state.player.vx)
    : (facing > 0 ? 0 : Math.PI);
  ctx.rotate(heading);
  ctx.fillStyle = '#ef6f53';
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(-r * 0.8, -r * 0.75);
  ctx.lineTo(-r * 0.8, r * 0.75);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export function drawMinimap(ctx, state, x, y, w, h) {
  ctx.save();
  // Deep-teal mount with the double gold edge, matching the HUD
  // plaques: outer rule, inner hairline, rice-paper chart inside.
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(x - 6, y - 6, w + 12, h + 12, 14); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = PALETTE.panelKeyline;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x - 2.5, y - 2.5, w + 5, h + 5, 11); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.clip();
  const { sx, sy } = paintContinent(ctx, x, y, w, h, 52);
  paintFog(ctx, state, x, y, w, h, 0.8);
  // route to the current objective: pale casing under the gold
  // dashes so it reads over fog and every biome
  const obj = currentObjective(state);
  ctx.strokeStyle = 'rgba(255,247,230,0.9)'; ctx.lineWidth = 5.5; ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(x + state.player.x * sx, y + state.player.y * sy);
  ctx.lineTo(x + obj.x * sx, y + obj.y * sy);
  ctx.stroke();
  ctx.strokeStyle = '#e8871e'; ctx.lineWidth = 3.2; ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(x + state.player.x * sx, y + state.player.y * sy);
  ctx.lineTo(x + obj.x * sx, y + obj.y * sy);
  ctx.stroke(); ctx.setLineDash([]);
  for (const town of TOWNS) {
    ctx.fillStyle = '#fff7e6';
    ctx.strokeStyle = '#17323b'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x + town.x * sx, y + town.y * sy, 4.4, 0, 6.29); ctx.fill(); ctx.stroke();
  }
  for (const tower of TOWERS) {
    towerMarker(ctx, x + tower.x * sx, y + tower.y * sy, state.quest.litTowers.has(tower.id), 6.5);
  }
  playerArrow(ctx, x + state.player.x * sx, y + state.player.y * sy, state.player.facing, 9, state);
  ctx.restore();
  ctx.font = `bold 14px ${FONT_BODY}`;
  const surveyed = `SURVEYED ${surveyPercent(state)}%`;
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x - 6, y + h + 12, ctx.measureText(surveyed).width + 24, 26, 8);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(surveyed, x + 6, y + h + 30);
}

export function drawBigMap(ctx, state, viewW, viewH) {
  ctx.fillStyle = 'rgba(10,26,32,0.72)';
  ctx.fillRect(0, 0, viewW, viewH);
  const mw = 856, mh = 560;
  const x = (viewW - mw) / 2 - 78, y = 94;
  ctx.save();
  // Rice-paper sheet on a deep-teal mount: paper gradient, gold
  // outer rule and inner hairline, fibre speckle on the margins.
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath(); ctx.roundRect(x - 30, y - 74, mw + 316, mh + 120, 20); ctx.fill();
  const paper = ctx.createLinearGradient(x, y - 66, x, y + mh + 38);
  paper.addColorStop(0, '#F8F1DC');
  paper.addColorStop(0.55, PALETTE.parchment);
  paper.addColorStop(1, '#EFE2C0');
  ctx.fillStyle = paper;
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(x - 22, y - 66, mw + 300, mh + 104, 18); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(138,98,56,0.45)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x - 15, y - 59, mw + 286, mh + 90, 14); ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold 34px ${FONT_TITLE}`;
  ctx.textAlign = 'left';
  ctx.fillText('THE CONTINENT OF SALT & PINE', x - 2, y - 26);
  ctx.font = `bold 17px ${FONT_BODY}`;
  ctx.fillStyle = '#7a5a30';
  const lit2 = String(state.quest.litTowers.size).padStart(2, '0');
  ctx.fillText(`Surveyed ${surveyPercent(state)}%  ·  Towers lit ${lit2}/05  ·  Landmarks ${state.quest.discovered.size}/${LANDMARKS.length}  ·  Crystals ${state.quest.crystals}/${CRYSTAL_TOTAL}  ·  Beam network (T) joins lit towers`, x, y + mh + 32);

  ctx.beginPath(); ctx.roundRect(x, y, mw, mh, 10); ctx.clip();
  const { sx, sy } = paintContinent(ctx, x, y, mw, mh, 30);
  paintFog(ctx, state, x, y, mw, mh, 1);
  const obj = currentObjective(state);
  // Route over the fog: cream casing, then bold vermilion dashes
  // marching toward the objective — the one line that must read.
  ctx.strokeStyle = 'rgba(255,247,230,0.95)'; ctx.lineWidth = 9; ctx.setLineDash([13, 10]);
  ctx.lineDashOffset = -state.time * 30;
  ctx.beginPath();
  ctx.moveTo(x + state.player.x * sx, y + state.player.y * sy);
  ctx.lineTo(x + obj.x * sx, y + obj.y * sy);
  ctx.stroke();
  ctx.strokeStyle = '#c8452c'; ctx.lineWidth = 5; ctx.setLineDash([13, 10]);
  ctx.beginPath();
  ctx.moveTo(x + state.player.x * sx, y + state.player.y * sy);
  ctx.lineTo(x + obj.x * sx, y + obj.y * sy);
  ctx.stroke(); ctx.setLineDash([]);
  // beam network: gold arcs joining every pair of lit towers
  const litTowers = TOWERS.filter((t) => state.quest.litTowers.has(t.id));
  ctx.strokeStyle = 'rgba(242,179,61,0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 7]);
  ctx.lineDashOffset = -state.time * 26;
  for (let i = 0; i < litTowers.length; i++) {
    for (let j = i + 1; j < litTowers.length; j++) {
      const a = litTowers[i], b = litTowers[j];
      ctx.beginPath();
      ctx.moveTo(x + a.x * sx, y + a.y * sy);
      ctx.quadraticCurveTo(x + (a.x + b.x) / 2 * sx, y + (Math.min(a.y, b.y) - 190) * sy,
        x + b.x * sx, y + b.y * sy);
      ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  // Region names in faded chart lettering, under the markers.
  ctx.textAlign = 'center';
  ctx.font = `italic bold 19px ${FONT_TITLE}`;
  const regions = [
    ['THE SALT COAST', 330, 1500, -Math.PI / 2, 'rgba(240,250,252,0.55)'],
    ['PINE FOREST', 1520, 430, 0, 'rgba(240,250,240,0.5)'],
    ['SNOWFIELDS', 4200, 430, 0, 'rgba(23,50,59,0.42)'],
    ['THE DUNES', 4520, 3220, 0, 'rgba(90,50,16,0.45)'],
    ['Mirror Lake', 3920, 2080, 0, 'rgba(240,250,252,0.6)'],
    ['Reed Pond', 1750, 2620, 0, 'rgba(240,250,252,0.6)'],
  ];
  for (const [label, wx, wy, rot, color] of regions) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.translate(x + wx * sx, y + wy * sy); ctx.rotate(rot);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  // Objective beacon: pulsing ring so the goal is unmissable.
  const pulse = 13 + Math.sin(state.time * 4) * 3.5;
  ctx.strokeStyle = 'rgba(200,69,44,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x + obj.x * sx, y + obj.y * sy, pulse, 0, 6.29); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,243,176,0.85)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x + obj.x * sx, y + obj.y * sy, pulse + 6, 0, 6.29); ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.font = `bold 16px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  for (const town of TOWNS) {
    const cx = x + town.x * sx + (town.id === 'dunecamp' ? -34 : 0), cy = y + town.y * sy;
    ctx.fillStyle = '#fff7e6'; ctx.strokeStyle = '#17323b'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy + 6); ctx.lineTo(cx - 7, cy - 1); ctx.lineTo(cx, cy - 8);
    ctx.lineTo(cx + 7, cy - 1); ctx.lineTo(cx + 7, cy + 6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = town.roof;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 1); ctx.lineTo(cx, cy - 9); ctx.lineTo(cx + 8, cy - 1);
    ctx.lineTo(cx + 5.5, cy - 1); ctx.lineTo(cx, cy - 6.4); ctx.lineTo(cx - 5.5, cy - 1);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(246,234,210,0.92)';
    const labelW = ctx.measureText(town.name).width + 12;
    ctx.beginPath(); ctx.roundRect(cx - labelW / 2, cy + 9, labelW, 22, 6); ctx.fill();
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(town.name, cx, cy + 25);
  }
  for (const tower of TOWERS) {
    const cx = x + tower.x * sx + (tower.id === 'dunewatch' ? 22 : 0), cy = y + tower.y * sy;
    towerMarker(ctx, cx, cy, state.quest.litTowers.has(tower.id), 10);
    ctx.fillStyle = 'rgba(23,50,59,0.88)';
    const labelW = ctx.measureText(tower.short).width + 12;
    ctx.beginPath(); ctx.roundRect(cx - labelW / 2, cy - 38, labelW, 22, 6); ctx.fill();
    ctx.fillStyle = '#fff7e6';
    ctx.fillText(tower.short, cx, cy - 22);
  }
  for (const lm of LANDMARKS) {
    if (!state.quest.discovered.has(lm.id)) continue;
    const cx = x + lm.x * sx, cy = y + lm.y * sy;
    ctx.fillStyle = '#1f7a72';
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-5, -5, 10, 10); ctx.restore();
  }
  playerArrow(ctx, x + state.player.x * sx, y + state.player.y * sy, state.player.facing, 13, state);
  ctx.fillStyle = '#c8452c';
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.fillText('YOU', x + state.player.x * sx, y + state.player.y * sy - 18);

  // legend column
  const lx = x + mw + 28;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold 21px ${FONT_TITLE}`;
  ctx.fillText('LEGEND', lx, y + 24);
  ctx.font = `15px ${FONT_BODY}`;
  const rows = [
    ['#f2b33d', 'Tower lit'], ['#5d6b72', 'Tower dark'],
    ['#f2b33d', 'Beam network (T)'],
    ['#fff7e6', 'Town'], ['#1f7a72', 'Landmark found'],
    ['#dec084', 'Road (fast)'], ['#8fb5af', 'River / lake'],
    ['#48684f', 'Pine forest'], ['#e2ae6e', 'Dunes'],
    ['#edefe2', 'Snowfields'], ['#9aa59a', 'Unexplored'],
    ['#ef6f53', 'You'],
  ];
  rows.forEach(([color, label], i) => {
    const ry = y + 50 + i * 31;
    const ix = lx + 11, iy = ry - 5;
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 1.6;
    if (label.startsWith('Tower')) {
      towerMarker(ctx, ix, iy + 3, label === 'Tower lit', 7);
    } else if (label.startsWith('Beam')) {
      ctx.strokeStyle = '#d99a26'; ctx.lineWidth = 3; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(lx, iy + 4);
      ctx.quadraticCurveTo(ix, iy - 9, lx + 22, iy + 4); ctx.stroke(); ctx.setLineDash([]);
    } else if (label === 'Town') {
      ctx.fillStyle = '#fff7e6'; ctx.strokeStyle = '#17323b';
      ctx.beginPath();
      ctx.moveTo(ix - 7, iy + 7); ctx.lineTo(ix - 7, iy); ctx.lineTo(ix, iy - 7);
      ctx.lineTo(ix + 7, iy); ctx.lineTo(ix + 7, iy + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (label === 'Landmark found') {
      ctx.fillStyle = color;
      ctx.save(); ctx.translate(ix, iy); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5.5, -5.5, 11, 11); ctx.restore();
    } else if (label === 'You') {
      ctx.fillStyle = color; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ix + 8, iy); ctx.lineTo(ix - 6, iy - 6); ctx.lineTo(ix - 6, iy + 6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(lx, ry - 14, 22, 18, 4); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(label, lx + 32, ry);
  });
  // Compass rose + scale bar in the legend column's free space.
  const compX = lx + 52, compY = y + mh - 92;
  ctx.save();
  ctx.translate(compX, compY);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const len = i % 2 === 0 ? 34 : 20;
    ctx.fillStyle = i === 0 ? '#c8452c' : (i % 2 === 0 ? '#8a6238' : '#c9a86a');
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * len, -Math.cos(a) * len);
    ctx.lineTo(Math.sin(a + 0.32) * 7, -Math.cos(a + 0.32) * 7);
    ctx.lineTo(Math.sin(a - 0.32) * 7, -Math.cos(a - 0.32) * 7);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold 17px ${FONT_TITLE}`;
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -42);
  ctx.restore();
  const scaleW = 500 * sx; // 500 world units = 100 m (5 units = 1 m)
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(lx + 108, compY + 22, scaleW / 2, 6);
  ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 1.4;
  ctx.strokeRect(lx + 108, compY + 22, scaleW, 6);
  ctx.font = `12px ${FONT_BODY}`;
  ctx.textAlign = 'left';
  ctx.fillText('0', lx + 106, compY + 44);
  ctx.fillText('50 m', lx + 104 + scaleW / 2, compY + 44);
  ctx.fillText('100 m', lx + 102 + scaleW, compY + 44);
  ctx.font = `bold 16px ${FONT_BODY}`;
  ctx.fillStyle = '#7a5a30';
  ctx.fillText('M / Esc — close map', lx, y + mh - 8);
  ctx.restore();
}
