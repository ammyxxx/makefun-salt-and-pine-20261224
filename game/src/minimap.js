// The surveyor's chart: a corner minimap that always matches the world
// (same biome function, same roads) and the full parchment map on M.
import { WORLD, TOWNS, TOWN_PLANS, TOWN_DOMAINS, TOWERS, TOWER_REGIONS, LANDMARKS, ROADS, RIVERS, CRYSTAL_TOTAL, biomeAt } from './world-gen.js';
import { currentObjective, surveyPercent } from './quests.js';
import { FONT_TITLE, FONT_BODY, PALETTE } from './config.js';
import { hash2 } from './random.js';

// Rice-paper chart palette (Gemini image review): the old shades
// were screen-saturated; these are pigment-on-rice-paper tones —
// muted teal water, washed greens, ochre dunes — three
// deterministic shades per biome for hillshade-like texture.
const MAP_SHADES = {
  ocean: ['#4A7D80', '#558A8A', '#639695'], lake: ['#6E9E9C', '#7FADA6', '#94BBB0'],
  river: ['#6E9E9C', '#7FADA6', '#94BBB0'], beach: ['#EDDFB8', '#F3E7C6', '#F8EFD4'],
  shore: ['#DFC997', '#E7D5A6', '#EFDFB6'], grass: ['#7E9C5E', '#8CA96C', '#9AB67C'],
  meadow: ['#CDB468', '#DCC27E', '#E7D193'], forest: ['#33523E', '#3C5E47', '#476B50'],
  desert: ['#D2954F', '#DCA45F', '#E7B473'], snow: ['#DFE4D2', '#E9ECDC', '#F3F4E8'],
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
  // Shallow-water halo: water cells touching land get a pale
  // turquoise wash, so the coast shelves instead of cutting off.
  ctx.fillStyle = 'rgba(190,222,205,0.5)';
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!WATER.has(cells[j * cols + i])) continue;
      const nearLand = (i > 0 && !WATER.has(cells[j * cols + i - 1]))
        || (i < cols - 1 && !WATER.has(cells[j * cols + i + 1]))
        || (j > 0 && !WATER.has(cells[(j - 1) * cols + i]))
        || (j < rows - 1 && !WATER.has(cells[(j + 1) * cols + i]));
      if (nearLand) ctx.fillRect(x + i * step * sx, y + j * step * sy, cw, ch);
    }
  }
  // Chart iconography (big map only): engraved mini-pines on the
  // forest, dune crescents, snow ticks, meadow flecks and wave
  // marks on open water — the classic survey-chart vocabulary.
  if (w > 420) {
    const gs = 120;
    for (let gy = gs / 2; gy < WORLD.h; gy += gs) {
      for (let gx = gs / 2; gx < WORLD.w; gx += gs) {
        const jx = gx + (hash2(gx, gy, 501) - 0.5) * 70;
        const jy = gy + (hash2(gx, gy, 503) - 0.5) * 70;
        const biome = biomeAt(jx, jy);
        const px = x + jx * sx, py = y + jy * sy;
        if (biome === 'forest') {
          ctx.fillStyle = 'rgba(24,48,34,0.55)';
          for (const [ox, oy, s] of [[-5, 3, 0.8], [4, 4, 0.65], [0, -3, 1]]) {
            ctx.beginPath();
            ctx.moveTo(px + ox, py + oy - 7 * s);
            ctx.lineTo(px + ox + 4.4 * s, py + oy + 3.4 * s);
            ctx.lineTo(px + ox - 4.4 * s, py + oy + 3.4 * s);
            ctx.closePath(); ctx.fill();
          }
        } else if (biome === 'desert') {
          ctx.strokeStyle = 'rgba(146,92,36,0.5)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.arc(px, py + 3, 7, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
          ctx.beginPath(); ctx.arc(px + 3, py + 7, 5, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
        } else if (biome === 'snow') {
          ctx.strokeStyle = 'rgba(120,140,150,0.45)'; ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(px - 5, py + 2); ctx.lineTo(px, py - 3); ctx.lineTo(px + 5, py + 2);
          ctx.stroke();
        } else if (biome === 'meadow' || biome === 'grass') {
          ctx.fillStyle = biome === 'meadow' ? 'rgba(160,116,40,0.4)' : 'rgba(70,104,52,0.4)';
          for (let d = 0; d < 3; d++) {
            ctx.beginPath();
            ctx.arc(px + (hash2(gx, gy + d, 507) - 0.5) * 14,
              py + (hash2(gx + d, gy, 509) - 0.5) * 10, 1.4, 0, 6.29);
            ctx.fill();
          }
        } else if (biome === 'ocean' && hash2(gx, gy, 511) > 0.45) {
          ctx.strokeStyle = 'rgba(240,250,248,0.4)'; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.arc(px - 4, py, 4, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
          ctx.beginPath(); ctx.arc(px + 4, py, 4, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
        }
      }
    }
  }
  // Coastline: inked edge under a pale surf line, engraved-chart
  // style, wherever land meets water.
  const coastPath = () => {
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
  };
  ctx.strokeStyle = 'rgba(38,66,66,0.55)';
  ctx.lineWidth = Math.max(2.2, w * 0.004);
  coastPath();
  ctx.strokeStyle = 'rgba(255,250,232,0.9)';
  ctx.lineWidth = Math.max(1.1, w * 0.002);
  coastPath();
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

// Fog of war (zhi): the chart is blank parchment until surveyed.
// Ground the surveyor has walked shows in a disc around every
// explored-trail point (plus a wider disc at the current spot);
// lighting a tower reveals its whole region at once — Brinewatch
// opens the Salt Coast, Pinewatch the Pine Forest, and so on.
// Everywhere else the fog is near-opaque: no terrain, no roads,
// no town names leak through. The route line and the objective
// beacon are painted over it, so the goal still reads.
const TRAIL_R = 370, HERE_R = 470;
function revealAmount(state, wx, wy) {
  // 1 = fully charted, 0 = deep fog, soft edge between.
  let clear = 0;
  for (const r of TOWER_REGIONS) {
    if (!state.quest.litTowers.has(r.tower)) continue;
    const d = Math.hypot((wx - r.cx) / r.rx, (wy - r.cy) / r.ry);
    clear = Math.max(clear, 1.06 - d);
    if (clear >= 1) return 1;
  }
  const dx0 = wx - state.player.x, dy0 = wy - state.player.y;
  clear = Math.max(clear, 1 - Math.hypot(dx0, dy0) / HERE_R);
  if (clear >= 1) return 1;
  for (const [tx, ty] of state.quest.exploredTrail || []) {
    const dx = wx - tx, dy = wy - ty;
    if (dx > TRAIL_R || dx < -TRAIL_R || dy > TRAIL_R || dy < -TRAIL_R) continue;
    clear = Math.max(clear, 1 - Math.hypot(dx, dy) / TRAIL_R);
    if (clear >= 1) return 1;
  }
  return clear;
}
export function isCharted(state, wx, wy) { return revealAmount(state, wx, wy) > 0.25; }

function paintFog(ctx, state, x, y, w, h, strength = 1) {
  const sx = w / WORLD.w, sy = h / WORLD.h;
  const cell = Math.max(5, w / 130);
  for (let py = y; py < y + h; py += cell) {
    for (let px = x; px < x + w; px += cell) {
      const wx = (px + cell / 2 - x) / sx, wy = (py + cell / 2 - y) / sy;
      const clear = revealAmount(state, wx, wy);
      const t = Math.min(1, Math.max(0, 0.16 - clear) / 0.16);
      const fog = t * t * (3 - 2 * t); // smoothstep edge
      if (fog <= 0.01) continue;
      // Blank-chart parchment, a touch darker than the paper sheet
      // with hash speckle so it reads as un-surveyed paper, and
      // near-opaque so un-walked terrain truly does not show.
      const sp = hash2(Math.round(px), Math.round(py), 613) * 0.05;
      ctx.fillStyle = `rgba(166,156,130,${Math.min(0.97, (0.94 * fog + sp * fog) * strength).toFixed(3)})`;
      ctx.fillRect(px, py, cell + 0.6, cell + 0.6);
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

// Town footprint on the chart (zhi: 灯塔在小镇内了地图上怎么没变):
// the towers stand on their town plaza edges, but a lone centre dot
// made them read as outside the town. Draw the real town domain
// ellipse and every house from TOWN_PLANS, so each tower triangle
// visibly sits among its town's houses.
function townFootprint(ctx, state, x, y, sx, sy, big) {
  for (const town of TOWNS) {
    if (!isCharted(state, town.x, town.y)) continue;
    const cx = x + town.x * sx, cy = y + town.y * sy;
    const [rx, ry] = TOWN_DOMAINS[town.id];
    ctx.fillStyle = 'rgba(248,240,220,0.20)';
    ctx.strokeStyle = town.plazaRing;
    ctx.globalAlpha = big ? 0.55 : 0.45;
    ctx.lineWidth = big ? 1.6 : 1.1;
    ctx.setLineDash(big ? [6, 5] : [3.5, 3]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * sx, ry * sy, 0, 0, 6.29);
    ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // Houses at their true plan offsets, roof-coloured.
    const hs = big ? 5.2 : 2.6;
    for (const [dx, dy] of TOWN_PLANS[town.id]) {
      const hx = x + (town.x + dx) * sx, hy = y + (town.y + dy) * sy;
      ctx.fillStyle = town.roof;
      ctx.strokeStyle = 'rgba(23,50,59,0.75)';
      ctx.lineWidth = big ? 1 : 0.7;
      ctx.beginPath();
      ctx.moveTo(hx - hs, hy + hs * 0.7);
      ctx.lineTo(hx - hs, hy - hs * 0.15);
      ctx.lineTo(hx, hy - hs);
      ctx.lineTo(hx + hs, hy - hs * 0.15);
      ctx.lineTo(hx + hs, hy + hs * 0.7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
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
  const { sx, sy } = paintContinent(ctx, x, y, w, h, 30);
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
  townFootprint(ctx, state, x, y, sx, sy, false);
  for (const town of TOWNS) {
    if (!isCharted(state, town.x, town.y)) continue; // fog hides un-found towns
    ctx.fillStyle = '#fff7e6';
    ctx.strokeStyle = '#17323b'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(x + town.x * sx, y + town.y * sy, 4.4, 0, 6.29); ctx.fill(); ctx.stroke();
  }
  for (const tower of TOWERS) {
    const lit = state.quest.litTowers.has(tower.id);
    if (!lit && obj.tower?.id !== tower.id && !isCharted(state, tower.x, tower.y)) continue;
    towerMarker(ctx, x + tower.x * sx, y + tower.y * sy, lit, 6.5);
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
  // Ancient scroll sheet: soft shadow pooled under the parchment,
  // deepest at the curled corners (drawn last, over the margins).
  for (let i = 5; i >= 1; i--) {
    ctx.fillStyle = `rgba(4,14,16,${0.055 * i})`;
    ctx.beginPath();
    ctx.roundRect(x - 22 + i * 2.2, y - 66 + i * 3.2, mw + 300, mh + 104, 18);
    ctx.fill();
  }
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
  ctx.fillText('THE CONTINENT OF SALT & PINE', x + 12, y - 28);
  // Gold rule under the title, diamond at its centre.
  ctx.strokeStyle = 'rgba(170,128,58,0.75)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x - 2, y - 16); ctx.lineTo(x + mw + 252, y - 16); ctx.stroke();
  ctx.fillStyle = '#aa803a';
  ctx.save(); ctx.translate(x + mw / 2 + 60, y - 16); ctx.rotate(Math.PI / 4);
  ctx.fillRect(-4.5, -4.5, 9, 9); ctx.restore();
  // Corner ornaments on the paper sheet.
  ctx.strokeStyle = 'rgba(170,128,58,0.85)'; ctx.lineWidth = 2;
  for (const [cx, cy, dx, dy] of [
    [x - 15, y - 59, 1, 1], [x + mw + 271, y - 59, -1, 1],
    [x - 15, y + mh + 31, 1, -1], [x + mw + 271, y + mh + 31, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 26, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * 26);
    ctx.stroke();
  }
  ctx.font = `bold 15.5px ${FONT_BODY}`;
  ctx.fillStyle = '#7a5a30';
  const lit2 = String(state.quest.litTowers.size).padStart(2, '0');
  ctx.fillText(`Surveyed ${surveyPercent(state)}%  ·  Towers lit ${lit2}/05  ·  Landmarks ${state.quest.discovered.size}/${LANDMARKS.length}  ·  Crystals ${state.quest.crystals}/${CRYSTAL_TOTAL}  ·  T — beam between lit towers`, x + 16, y + mh + 26);

  ctx.beginPath(); ctx.roundRect(x, y, mw, mh, 10); ctx.clip();
  const { sx, sy } = paintContinent(ctx, x, y, mw, mh, 16);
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
    if (!isCharted(state, wx, wy)) continue; // no name on un-surveyed ground
    ctx.save();
    ctx.translate(x + wx * sx, y + wy * sy); ctx.rotate(rot);
    ctx.fillStyle = 'rgba(30,44,40,0.28)';
    ctx.fillText(label, 1.2, 1.2);
    ctx.fillStyle = color;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  townFootprint(ctx, state, x, y, sx, sy, true);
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
    if (!isCharted(state, town.x, town.y)) continue; // fog hides un-found towns
    const cx = x + town.x * sx, cy = y + town.y * sy; // exact town centre; tower stands inside the footprint ring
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
    ctx.fillStyle = 'rgba(248,240,220,0.94)';
    ctx.strokeStyle = 'rgba(138,98,56,0.65)'; ctx.lineWidth = 1.2;
    const labelW = ctx.measureText(town.name).width + 14;
    ctx.beginPath(); ctx.roundRect(cx - labelW / 2, cy + 9, labelW, 22, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(town.name, cx, cy + 25);
  }
  for (const tower of TOWERS) {
    const lit = state.quest.litTowers.has(tower.id);
    const isObj = obj.tower?.id === tower.id;
    if (!lit && !isObj && !isCharted(state, tower.x, tower.y)) continue;
    const cx = x + tower.x * sx, cy = y + tower.y * sy; // exact in-town tower position, no marker nudge
    towerMarker(ctx, cx, cy, lit, 10);
    ctx.fillStyle = lit ? 'rgba(250,236,200,0.96)' : 'rgba(240,238,228,0.94)';
    ctx.strokeStyle = lit ? 'rgba(190,138,44,0.9)' : 'rgba(96,110,116,0.8)';
    ctx.lineWidth = 1.3;
    const labelW = ctx.measureText(tower.short).width + 14;
    const lx2 = cx + (tower.id === 'saltspire' ? 30 : 0); // label only; marker stays at true position
    ctx.beginPath(); ctx.roundRect(lx2 - labelW / 2, cy - 38, labelW, 22, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(tower.short, lx2, cy - 22);
  }
  for (const lm of LANDMARKS) {
    if (!state.quest.discovered.has(lm.id) || !isCharted(state, lm.x, lm.y)) continue;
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
  ctx.strokeStyle = 'rgba(170,128,58,0.7)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(lx, y + 34); ctx.lineTo(lx + 208, y + 34); ctx.stroke();
  ctx.font = `15px ${FONT_BODY}`;
  const rows = [
    ['#f2b33d', 'Tower lit'], ['#5d6b72', 'Tower dark'],
    ['#f2b33d', 'Beam network (T)'],
    ['#fff7e6', 'Town'], ['#1f7a72', 'Landmark found'],
    ['#dec084', 'Road (fast)'], ['#8fb5af', 'River / lake'],
    ['#48684f', 'Pine forest'], ['#e2ae6e', 'Dunes'],
    ['#edefe2', 'Snowfields'], ['#a69c82', 'Fog — walk / light towers'],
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

  // Parchment ageing + curled corners (zhi: 古羊皮卷,四角微微
  // 卷曲阴影): edge gradients darken the sheet rim like handled
  // old skin; each corner lifts into a small curl — underside in
  // shadow, top face catching light, cast shadow on the sheet.
  ctx.save();
  const px0 = x - 22, py0 = y - 66, pw = mw + 300, ph = mh + 104;
  ctx.beginPath(); ctx.roundRect(px0, py0, pw, ph, 18); ctx.clip();
  const edge = (gx0, gy0, gx1, gy1) => {
    const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    g.addColorStop(0, 'rgba(110,78,34,0.34)');
    g.addColorStop(1, 'rgba(110,78,34,0)');
    ctx.fillStyle = g; ctx.fillRect(px0, py0, pw, ph);
  };
  edge(px0, py0, px0 + 46, py0); edge(px0 + pw, py0, px0 + pw - 46, py0);
  edge(px0, py0, px0, py0 + 40); edge(px0, py0 + ph, px0, py0 + ph - 44);
  // Age spots: faint foxing blotches, hash-placed on the margins.
  for (let i = 0; i < 26; i++) {
    const fx = px0 + hash2(i, 41, 701) * pw, fy = py0 + hash2(i, 43, 709) * ph;
    if (fx > x - 6 && fx < x + mw + 6 && fy > y - 6 && fy < y + mh + 6) continue;
    ctx.fillStyle = `rgba(140,102,52,${0.05 + hash2(i, 47, 719) * 0.07})`;
    ctx.beginPath(); ctx.arc(fx, fy, 3 + hash2(i, 53, 727) * 9, 0, 6.29); ctx.fill();
  }
  ctx.restore();
  // Four curls, each a lifted corner flap with its own shadow.
  const curl = (cx, cy, dx, dy, size) => {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(dx, dy);
    // cast shadow of the lifted flap on the sheet below
    ctx.fillStyle = 'rgba(60,40,14,0.35)';
    ctx.beginPath();
    ctx.moveTo(2, size * 0.92);
    ctx.quadraticCurveTo(size * 0.55, size * 0.62, size * 0.98, 4);
    ctx.quadraticCurveTo(size * 0.6, size * 0.34, size * 0.3, size * 0.78);
    ctx.quadraticCurveTo(size * 0.14, size * 0.95, 2, size * 0.92);
    ctx.fill();
    // flap underside (darker, in shade)
    const under = ctx.createLinearGradient(0, 0, size, size);
    under.addColorStop(0, '#D9C69A'); under.addColorStop(1, '#B49B6B');
    ctx.fillStyle = under;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.quadraticCurveTo(size * 0.42, size * 0.5, size, 0);
    ctx.quadraticCurveTo(size * 0.52, size * 0.18, size * 0.2, size * 0.62);
    ctx.quadraticCurveTo(size * 0.06, size * 0.86, 0, size);
    ctx.fill();
    // lit rim where the curl catches the light
    ctx.strokeStyle = 'rgba(255,248,224,0.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.quadraticCurveTo(size * 0.42, size * 0.5, size, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,90,44,0.55)'; ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(size * 0.2, size * 0.62);
    ctx.quadraticCurveTo(size * 0.52, size * 0.18, size, 0);
    ctx.stroke();
    ctx.restore();
  };
  curl(px0 + 3, py0 + 3, 1, 1, 31);
  curl(px0 + pw - 3, py0 + 3, -1, 1, 36);
  curl(px0 + 3, py0 + ph - 3, 1, -1, 35);
  curl(px0 + pw - 3, py0 + ph - 3, -1, -1, 48);
}
