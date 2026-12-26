// Terrain painting: biome tiles with seeded texture, animated water,
// dirt roads with wheel ruts, the river, plank bridges and town plazas.
import { TILE } from './config.js';
import { ROADS, RIVERS, TOWNS, LAKES, WORLD, biomeAt, coastX, lakeFactor, riverDistance } from './world-gen.js';
import { hash2, clamp } from './random.js';

// World palette anchored on deep sea #233F4B, pine forest #18352F
// and sand-rock #B6A98B; mid-tones are tints of those three.
// Exaggerated on purpose (zhi: terrain differences too small):
// white salt flat vs turquoise sea, gold-green flower meadow vs
// near-black pine floor, blue-white snow vs orange dunes. No two
// neighbouring biomes share a hue family any more.
const BIOME_COLORS = {
  ocean: ['#1B7F96', '#146B84', '#2292A8'],
  lake: ['#2E8AA8', '#257A96', '#3A9AB8'],
  river: ['#2E8AA8', '#257A96', '#3A9AB8'],
  beach: ['#F7EFDB', '#F2E6C8', '#FCF6E6'],
  shore: ['#EFE0BC', '#E6D3A4', '#F6EAC6'],
  grass: ['#6FA84A', '#639C40', '#7BB456'],
  meadow: ['#C7B84B', '#BBA83E', '#D3C258'],
  forest: ['#173D28', '#12331F', '#1D4A30'],
  desert: ['#E89B4A', '#DE8A38', '#F2AC5C'],
  snow: ['#EAF4FA', '#DCECF6', '#F6FBFE'],
};

// Visual-only town influence: each town paints its own biome in a
// noisy disc, so Saltmere is flower-gold and Pine Hollow is dark
// forest floor right up to the plaza. Collision/speed still read
// biomeAt in world-gen — gameplay is untouched.
export function paintBiomeAt(x, y) {
  const base = biomeAt(x, y);
  if (base === 'ocean' || base === 'lake' || base === 'river') return base;
  // Nearest town wins where paint discs overlap: Brinehaven's long
  // salt-coast ellipse reaches Pine Hollow's south edge, and that
  // ground is forest floor, not white salt (cover foreground).
  let best = null, bestScore = 1;
  for (const town of TOWNS) {
    let score;
    if (town.id === 'brinehaven') {
      // The salt coast region is genuinely big: a long beach ellipse
      // ~1560 x 2040 round the scattered fishing village.
      const e = Math.hypot((x - town.x) / 780, (y - town.y) / 1020);
      const edge = 1 + Math.sin(Math.atan2(y - town.y, x - town.x) * 5 + town.x) * 0.07;
      score = e / edge;
    } else {
      const d = Math.hypot(x - town.x, (y - town.y) * 1.25);
      const edge = 440 + Math.sin(Math.atan2(y - town.y, x - town.x) * 5 + town.x) * 52;
      score = d / edge;
    }
    if (score < bestScore) { bestScore = score; best = town; }
  }
  return best ? best.biome : base;
}

export function biomeColor(biome, tx, ty) {
  const shades = BIOME_COLORS[biome] || BIOME_COLORS.grass;
  return shades[Math.floor(hash2(tx, ty, 31) * shades.length) % shades.length];
}

// Biome identity pass: each ground has its own material language —
// salt polygons, flower sea + wheat, needle litter + ferns, ice
// cracks, dune ripples. Texture alone names the region.
function drawTileTexture(ctx, biome, x, y, tx, ty, time) {
  const r1 = hash2(tx, ty, 41), r2 = hash2(tx, ty, 43), r3 = hash2(tx, ty, 47);
  if (biome === 'forest') {
    // near-black needle litter, moss pools, fern fans, toadstools
    ctx.fillStyle = r1 > 0.5 ? 'rgba(46,110,66,0.35)' : 'rgba(6,24,14,0.4)';
    ctx.beginPath();
    ctx.ellipse(x + 8 + r2 * 24, y + 8 + r3 * 24, 17 + r1 * 9, 10 + r2 * 6, r3 * 3, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,50,0.55)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const nx = x + 4 + hash2(tx * 5 + i, ty, 53) * (TILE - 8);
      const ny = y + 5 + hash2(tx, ty * 5 + i, 59) * (TILE - 10);
      ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(nx + 7, ny + 3); ctx.stroke();
    }
    if (r2 > 0.35) { // fern fan
      const fx = x + 10 + r3 * 20, fy = y + 22 + r1 * 12;
      ctx.strokeStyle = 'rgba(64,160,92,0.85)'; ctx.lineWidth = 2;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath(); ctx.moveTo(fx, fy);
        ctx.quadraticCurveTo(fx + i * 5, fy - 10, fx + i * 8, fy - 15 + Math.abs(i) * 2);
        ctx.stroke();
      }
    }
    if (r3 > 0.72) { // red toadstool cluster
      const mx = x + 8 + r1 * 24, my = y + 16 + r2 * 16;
      ctx.fillStyle = '#f2ead8'; ctx.fillRect(mx - 2, my - 5, 4, 6);
      ctx.fillStyle = '#d94f3d';
      ctx.beginPath(); ctx.ellipse(mx, my - 6, 7, 4.6, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(mx - 2.4, my - 8, 1.4, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(mx + 2.6, my - 7, 1.1, 0, 6.29); ctx.fill();
    }
  } else if (biome === 'grass' || biome === 'meadow') {
    // soft light/shade patch breaks the tile grid
    ctx.fillStyle = r1 > 0.5 ? 'rgba(255,246,190,0.10)' : 'rgba(20,60,30,0.12)';
    ctx.beginPath();
    ctx.ellipse(x + 8 + r2 * 24, y + 8 + r3 * 24, 15 + r1 * 10, 9 + r2 * 6, r3 * 3, 0, 6.29);
    ctx.fill();
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const gx = x + 4 + hash2(tx * 5 + i, ty, 53) * (TILE - 8);
      const gy = y + 8 + hash2(tx, ty * 5 + i, 59) * (TILE - 10);
      const lean = (hash2(tx + i, ty + i, 61) - 0.5) * 5;
      ctx.strokeStyle = biome === 'meadow'
        ? (i % 3 === 0 ? 'rgba(246,211,101,0.85)' : 'rgba(140,170,60,0.6)')
        : (i % 3 === 0 ? 'rgba(190,230,140,0.55)' : 'rgba(46,104,40,0.5)');
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + lean, gy - 5, gx + lean * 1.6, gy - 9);
      ctx.moveTo(gx + 4, gy); ctx.quadraticCurveTo(gx + 5 + lean, gy - 6, gx + 7 + lean, gy - 10);
      ctx.stroke();
    }
    if (biome === 'meadow') {
      // flower sea: dense drifts + golden wheat heads, not sprinkles
      for (let i = 0; i < 7; i++) {
        const fx = x + 6 + hash2(tx * 7 + i, ty, 67) * (TILE - 12);
        const fy = y + 6 + hash2(tx, ty * 7 + i, 71) * (TILE - 12);
        ctx.fillStyle = ['#f6d365', '#f2a7c3', '#ffffff', '#e8b4e0'][Math.floor(hash2(tx + i, ty, 73) * 4) % 4];
        for (let p = 0; p < 5; p++) {
          const a = p * 1.257;
          ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 2.6, fy + Math.sin(a) * 2.6, 2.1, 0, 6.29); ctx.fill();
        }
        ctx.fillStyle = '#f2b33d';
        ctx.beginPath(); ctx.arc(fx, fy, 1.7, 0, 6.29); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(232,180,70,0.9)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        const wx = x + 6 + hash2(tx * 9 + i, ty, 137) * (TILE - 12);
        const wy = y + 18 + hash2(tx, ty * 9 + i, 139) * (TILE - 20);
        ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 2, wy - 13); ctx.stroke();
        ctx.fillStyle = '#f6d365';
        ctx.beginPath(); ctx.ellipse(wx + 2, wy - 15, 3, 5.5, 0.3, 0, 6.29); ctx.fill();
      }
    }
  } else if (biome === 'desert') {
    // orange dune field: wind ripples in rows, crest light, lee shade
    ctx.fillStyle = r1 > 0.5 ? 'rgba(255,220,160,0.22)' : 'rgba(190,110,40,0.20)';
    ctx.beginPath();
    ctx.ellipse(x + TILE / 2, y + TILE * 0.7, TILE * 0.62, 11 + r1 * 6, 0, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,205,0.65)';
    ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x + TILE / 2, y + TILE + 6, 16 + r1 * 10, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(178,128,58,0.45)';
    ctx.beginPath();
    ctx.arc(x + TILE / 2, y + TILE + 11, 16 + r1 * 10, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.fillStyle = 'rgba(150,80,30,0.55)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(x + 5 + hash2(tx * 3 + i, ty, 79) * (TILE - 10),
        y + 5 + hash2(tx, ty * 3 + i, 83) * (TILE - 10), 1.4, 0, 6.29);
      ctx.fill();
    }
    ctx.lineWidth = 1.7;
    for (let row = 0; row < 3; row++) {
      ctx.strokeStyle = row % 2 ? 'rgba(255,236,190,0.55)' : 'rgba(196,112,44,0.5)';
      ctx.beginPath();
      for (let px = 0; px <= TILE; px += 8) {
        const py = y + 9 + row * 13 + Math.sin((x + px) * 0.11 + row * 2.2) * 3.4;
        if (px === 0) ctx.moveTo(x + px, py); else ctx.lineTo(x + px, py);
      }
      ctx.stroke();
    }
  } else if (biome === 'snow') {
    // blue-white snowfield: ice-blue drift shade + crack lines
    ctx.fillStyle = 'rgba(150,196,230,0.45)';
    ctx.beginPath();
    ctx.ellipse(x + 10 + r2 * 20, y + 12 + r3 * 18, 14, 7, r1 * 2, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    for (let i = 0; i < 4; i++) {
      if (hash2(tx + i, ty, 89) > 0.3) {
        ctx.beginPath();
        ctx.arc(x + 6 + hash2(tx * 3 + i, ty, 97) * (TILE - 12),
          y + 6 + hash2(tx, ty * 3 + i, 101) * (TILE - 12), 2.1, 0, 6.29);
        ctx.fill();
      }
    }
    if (r2 > 0.45) { // ice crack with a pale blue core
      const cx0 = x + 6 + r3 * 16, cy0 = y + 8 + r1 * 20;
      ctx.strokeStyle = 'rgba(90,167,214,0.75)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx0, cy0); ctx.lineTo(cx0 + 11, cy0 + 6); ctx.lineTo(cx0 + 19, cy0 + 3);
      ctx.moveTo(cx0 + 11, cy0 + 6); ctx.lineTo(cx0 + 14, cy0 + 14);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx0, cy0 - 1.6); ctx.lineTo(cx0 + 11, cy0 + 4.4); ctx.stroke();
    }
  } else if (biome === 'beach' || biome === 'shore') {
    // white salt flat: cracked salt polygons + shell flecks
    ctx.strokeStyle = 'rgba(196,172,120,0.65)'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    const pcx = x + 12 + r2 * 16, pcy = y + 12 + r3 * 16;
    for (let p = 0; p < 6; p++) {
      const a = p * 1.047 + r1 * 2;
      const px = pcx + Math.cos(a) * (11 + r3 * 5), py = pcy + Math.sin(a) * (8 + r2 * 4);
      if (p === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(x + 8 + r2 * 24, y + 10 + r3 * 20, 13, 7, r1 * 3, 0, 6.29);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(190,160,100,0.55)' : 'rgba(255,250,230,0.7)';
      ctx.beginPath();
      ctx.arc(x + 4 + hash2(tx * 5 + i, ty, 103) * (TILE - 8),
        y + 4 + hash2(tx, ty * 5 + i, 107) * (TILE - 8), 1.5, 0, 6.29);
      ctx.fill();
    }
  } else if (biome === 'ocean' || biome === 'lake' || biome === 'river') {
    for (let i = 0; i < 2; i++) {
      const wave = Math.sin(time * 1.6 + tx * 1.3 + ty * 2.1 + i * 2.4) * 4;
      ctx.strokeStyle = i ? 'rgba(160,220,235,0.30)' : 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(x + TILE / 2 + wave + (i ? -7 : 5), y + 10 + i * 15 + r1 * 8, 9 - i * 2, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
  }
}

export function drawTerrain(ctx, view, time) {
  const tx0 = Math.floor(view.x0 / TILE), tx1 = Math.ceil(view.x1 / TILE);
  const ty0 = Math.floor(view.y0 / TILE), ty1 = Math.ceil(view.y1 / TILE);
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const x = tx * TILE, y = ty * TILE;
      const biome = paintBiomeAt(x + TILE / 2, y + TILE / 2);
      ctx.fillStyle = biomeColor(biome, tx, ty);
      ctx.fillRect(x - 1, y - 1, TILE + 2, TILE + 2);
      drawTileTexture(ctx, biome, x, y, tx, ty, time);
    }
  }
  drawWaterBodies(ctx, view, time);
  drawShorelineFoam(ctx, view, time);
}

// Smooth water shapes over the tile grid: the ocean follows the curved
// coastline and Mirror Lake is a true ellipse, so shores never stair-step.
export function drawWaterBodies(ctx, view, time) {
  if (view.x0 < 2320) {
    const sea = ctx.createLinearGradient(view.x0, 0, 2320, 0);
    sea.addColorStop(0, '#0F5E78');
    sea.addColorStop(0.75, '#1B7F96');
    sea.addColorStop(1, '#35A8BC');
    ctx.fillStyle = sea;
    ctx.beginPath();
    ctx.moveTo(view.x0 - 60, view.y0 - 60);
    for (let y = view.y0 - 60; y <= view.y1 + 60; y += 30) ctx.lineTo(coastX(y), y);
    ctx.lineTo(view.x0 - 60, view.y1 + 60);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      const wy = view.y0 + ((i * 173 + 60) % Math.max(200, view.y1 - view.y0));
      const wx = coastX(wy) - 60 - (i % 3) * 55;
      const wave = Math.sin(time * 1.7 + i * 2.2) * 6;
      ctx.beginPath();
      ctx.arc(wx + wave, wy, 22, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
  }
  for (const lake of LAKES) {
    if (!(view.x1 > lake.x - lake.rx - 80 && view.x0 < lake.x + lake.rx + 80 &&
        view.y1 > lake.y - lake.ry - 80 && view.y0 < lake.y + lake.ry + 80)) continue;
    ctx.fillStyle = '#e3d29b';
    ctx.beginPath(); ctx.ellipse(lake.x, lake.y, lake.rx + 26, lake.ry + 20, 0, 0, 6.29); ctx.fill();
    const grad = ctx.createRadialGradient(lake.x - 60, lake.y - 40, 40, lake.x, lake.y, lake.rx);
    grad.addColorStop(0, '#4A8A9C');
    grad.addColorStop(0.55, '#2E6B7E');
    grad.addColorStop(1, '#233F4B');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(lake.x, lake.y, lake.rx, lake.ry, 0, 0, 6.29); ctx.fill();
    // sun glitter path: short amber dashes drifting on the surface
    ctx.strokeStyle = 'rgba(209,164,95,0.55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const gx = lake.x - lake.rx * 0.62 + (i % 5) * lake.rx * 0.3 + Math.sin(time * 1.4 + i * 2.3) * 9;
      const gy = lake.y - lake.ry * 0.47 + Math.floor(i / 5) * lake.ry * 0.33 + (i % 3) * 13;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + 24 + (i % 3) * 8, gy); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(241,235,221,0.5)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.13 + 0.4;
      const wx = lake.x + Math.cos(a) * lake.rx * 0.55;
      const wy = lake.y + Math.sin(a) * lake.ry * 0.55;
      const wave = Math.sin(time * 1.9 + i * 1.8) * 7;
      ctx.beginPath();
      ctx.arc(wx + wave, wy, 26, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  }
}

function drawShorelineFoam(ctx, view, time) {
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let y = Math.max(0, view.y0 - 40); y <= Math.min(WORLD.h, view.y1 + 40); y += 26) {
    const x = coastX(y) + Math.sin(time * 1.4 + y * 0.02) * 5;
    if (y === Math.max(0, view.y0 - 40)) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function strokePolyline(ctx, line, width, style, dash) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash || []);
  ctx.beginPath();
  line.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawRiver(ctx, time) {
  for (const river of RIVERS) {
    strokePolyline(ctx, river, 86, '#d9c48d');
    strokePolyline(ctx, river, 72, '#3793ae');
    strokePolyline(ctx, river, 46, '#45a6c0');
    ctx.save();
    ctx.globalAlpha = 0.5;
    const flow = river.map(([x, y], i) => [x + Math.sin(time * 2 + i * 1.7) * 9, y]);
    strokePolyline(ctx, flow, 5, '#dff6fb', [26, 34]);
    ctx.restore();
  }
}

export function drawRoads(ctx) {
  for (const road of ROADS) strokePolyline(ctx, road, 58, 'rgba(120,92,50,0.55)');
  for (const road of ROADS) strokePolyline(ctx, road, 54, '#c9a86a');
  for (const road of ROADS) strokePolyline(ctx, road, 44, '#dec084');
  for (const road of ROADS) strokePolyline(ctx, road, 30, '#e8cd92');
  // twin wheel ruts + scattered edge stones give the dirt a surface
  for (const road of ROADS) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    for (const off of [-11, 11]) {
      const shifted = road.map(([x, y]) => [x + off * 0.4, y + off]);
      strokePolyline(ctx, shifted, 3.5, '#b28c52', [18, 22]);
    }
    ctx.restore();
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const steps = Math.floor(Math.hypot(bx - ax, by - ay) / 46);
      for (let sIdx = 0; sIdx < steps; sIdx++) {
        const t = (sIdx + hash2(i * 31 + sIdx, 7, 113)) / Math.max(1, steps);
        const side = hash2(i + sIdx, 11, 127) > 0.5 ? 1 : -1;
        const px = ax + (bx - ax) * t + side * (24 + hash2(sIdx, i, 131) * 7);
        const py = ay + (by - ay) * t + side * 9;
        ctx.fillStyle = 'rgba(150,138,118,0.85)';
        ctx.beginPath(); ctx.ellipse(px, py, 4.6, 3.2, t * 3, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,250,235,0.55)';
        ctx.beginPath(); ctx.ellipse(px - 1.4, py - 1.2, 2.2, 1.4, t * 3, 0, 6.29); ctx.fill();
      }
    }
  }
  // Town plazas in each town's own material: salt-white/teal ring,
  // warm cobble, dark forest earth, ice disc, terracotta sand.
  for (const town of TOWNS) {
    const grad = ctx.createRadialGradient(town.x - 20, town.y - 16, 10, town.x, town.y, 92);
    grad.addColorStop(0, town.plaza[0]);
    grad.addColorStop(1, town.plaza[1]);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(town.x, town.y, 86, 64, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = town.plazaRing;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 2;
    for (const rr of [0.78, 0.55, 0.33]) {
      ctx.beginPath(); ctx.ellipse(town.x, town.y, 86 * rr, 64 * rr, 0, 0, 6.29); ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(town.x + Math.cos(a) * 28, town.y + Math.sin(a) * 21);
      ctx.lineTo(town.x + Math.cos(a) * 84, town.y + Math.sin(a) * 62);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = town.plazaRing;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(town.x, town.y, 86, 64, 0, 0, 6.29); ctx.stroke();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = town.plazaRing;
    ctx.beginPath(); ctx.ellipse(town.x, town.y, 26, 19, 0, 0, 6.29); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

export function drawBridges(ctx, bridges) {
  for (const b of bridges) {
    const angle = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
    const length = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) + 46;
    ctx.save();
    ctx.translate((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(20,50,60,0.28)';
    ctx.fillRect(-length / 2 + 5, -20, length, 52);
    ctx.fillStyle = '#9a6b3f';
    ctx.fillRect(-length / 2, -27, length, 54);
    ctx.fillStyle = '#b07f4c';
    for (let x = -length / 2 + 4; x < length / 2 - 6; x += 17) {
      ctx.fillRect(x, -25, 12, 50);
    }
    ctx.fillStyle = '#7c5327';
    ctx.fillRect(-length / 2, -31, length, 7);
    ctx.fillRect(-length / 2, 24, length, 7);
    ctx.fillStyle = '#5f3f1d';
    for (let x = -length / 2 + 8; x < length / 2; x += 34) {
      ctx.fillRect(x, -34, 6, 12);
      ctx.fillRect(x, 22, 6, 12);
    }
    ctx.restore();
  }
}

export function drawDock(ctx, dock) {
  ctx.save();
  ctx.translate(dock.x, dock.y);
  ctx.fillStyle = 'rgba(20,50,60,0.25)';
  ctx.fillRect(-14, -16, 96, 44);
  ctx.fillStyle = '#9a6b3f';
  ctx.fillRect(-20, -22, 96, 44);
  ctx.fillStyle = '#b07f4c';
  for (let x = -16; x < 72; x += 15) ctx.fillRect(x, -20, 10, 40);
  ctx.fillStyle = '#5f3f1d';
  ctx.fillRect(62, -30, 7, 14); ctx.fillRect(62, 16, 7, 14);
  ctx.restore();
}

export function waterDepthShade(x, y) {
  return clamp(1 - lakeFactor(x, y), 0, 1) + clamp(1 - riverDistance(x, y) / 90, 0, 1);
}
