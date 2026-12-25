// Terrain painting: biome tiles with seeded texture, animated water,
// dirt roads with wheel ruts, the river, plank bridges and town plazas.
import { TILE } from './config.js';
import { ROADS, RIVER, TOWNS, LAKE, biomeAt, coastX, lakeFactor, riverDistance } from './world-gen.js';
import { hash2, clamp } from './random.js';

// World palette anchored on deep sea #233F4B, pine forest #18352F
// and sand-rock #B6A98B; mid-tones are tints of those three.
const BIOME_COLORS = {
  ocean: ['#2A5A6E', '#233F4B', '#32667A'],
  lake: ['#2E6B7E', '#2A5F70', '#38788C'],
  river: ['#2E6B7E', '#2A5F70', '#38788C'],
  beach: ['#D9C69C', '#CDBA90', '#E4D2A8'],
  shore: ['#C9B98F', '#B6A98B', '#D3C29C'],
  grass: ['#6FA653', '#659C4B', '#7AB15C'],
  meadow: ['#82B85E', '#79AC55', '#8DC168'],
  forest: ['#2E5C40', '#274F37', '#356848'],
  desert: ['#DDBB82', '#D2AC6E', '#E6C891'],
  snow: ['#EDF2F0', '#E0E9E6', '#F5F8F6'],
};

export function biomeColor(biome, tx, ty) {
  const shades = BIOME_COLORS[biome] || BIOME_COLORS.grass;
  return shades[Math.floor(hash2(tx, ty, 31) * shades.length) % shades.length];
}

// Polish pass: every biome gets layered material texture — soft
// tonal patches under fine detail (grass blades, sand grain, dune
// shading, layered wavelets) so no tile reads as a flat color block.
function drawTileTexture(ctx, biome, x, y, tx, ty, time) {
  const r1 = hash2(tx, ty, 41), r2 = hash2(tx, ty, 43), r3 = hash2(tx, ty, 47);
  if (biome === 'grass' || biome === 'meadow' || biome === 'forest') {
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
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(190,230,140,0.55)'
        : biome === 'forest' ? 'rgba(24,64,32,0.55)' : 'rgba(46,104,40,0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + lean, gy - 5, gx + lean * 1.6, gy - 9);
      ctx.moveTo(gx + 4, gy); ctx.quadraticCurveTo(gx + 5 + lean, gy - 6, gx + 7 + lean, gy - 10);
      ctx.stroke();
    }
    if (biome === 'meadow' && r1 > 0.45) {
      for (let i = 0; i < 3; i++) {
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
    }
  } else if (biome === 'desert') {
    ctx.fillStyle = r1 > 0.5 ? 'rgba(255,240,200,0.14)' : 'rgba(180,130,60,0.12)';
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
    ctx.fillStyle = 'rgba(150,105,55,0.5)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(x + 5 + hash2(tx * 3 + i, ty, 79) * (TILE - 10),
        y + 5 + hash2(tx, ty * 3 + i, 83) * (TILE - 10), 1.4, 0, 6.29);
      ctx.fill();
    }
  } else if (biome === 'snow') {
    ctx.fillStyle = 'rgba(190,215,230,0.35)';
    ctx.beginPath();
    ctx.ellipse(x + 10 + r2 * 20, y + 12 + r3 * 18, 14, 7, r1 * 2, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 3; i++) {
      if (hash2(tx + i, ty, 89) > 0.35) {
        ctx.beginPath();
        ctx.arc(x + 6 + hash2(tx * 3 + i, ty, 97) * (TILE - 12),
          y + 6 + hash2(tx, ty * 3 + i, 101) * (TILE - 12), 1.9, 0, 6.29);
        ctx.fill();
      }
    }
  } else if (biome === 'beach' || biome === 'shore') {
    ctx.fillStyle = 'rgba(255,248,220,0.22)';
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
      const biome = biomeAt(x + TILE / 2, y + TILE / 2);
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
  if (view.x0 < 560) {
    const sea = ctx.createLinearGradient(view.x0, 0, 560, 0);
    sea.addColorStop(0, '#233F4B');
    sea.addColorStop(0.75, '#2A5A6E');
    sea.addColorStop(1, '#3A7A8C');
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
  if (view.x1 > LAKE.x - LAKE.rx - 80 && view.x0 < LAKE.x + LAKE.rx + 80 &&
      view.y1 > LAKE.y - LAKE.ry - 80 && view.y0 < LAKE.y + LAKE.ry + 80) {
    ctx.fillStyle = '#e3d29b';
    ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx + 26, LAKE.ry + 20, 0, 0, 6.29); ctx.fill();
    const grad = ctx.createRadialGradient(LAKE.x - 60, LAKE.y - 40, 40, LAKE.x, LAKE.y, LAKE.rx);
    grad.addColorStop(0, '#4A8A9C');
    grad.addColorStop(0.55, '#2E6B7E');
    grad.addColorStop(1, '#233F4B');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, 6.29); ctx.fill();
    // sun glitter path: short amber dashes drifting on the surface
    ctx.strokeStyle = 'rgba(209,164,95,0.55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const gx = LAKE.x - 190 + (i % 5) * 62 + Math.sin(time * 1.4 + i * 2.3) * 9;
      const gy = LAKE.y - 92 + Math.floor(i / 5) * 64 + (i % 3) * 13;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + 24 + (i % 3) * 8, gy); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(241,235,221,0.5)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.13 + 0.4;
      const wx = LAKE.x + Math.cos(a) * LAKE.rx * 0.55;
      const wy = LAKE.y + Math.sin(a) * LAKE.ry * 0.55;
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
  for (let y = Math.max(0, view.y0 - 40); y <= Math.min(1700, view.y1 + 40); y += 26) {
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
  strokePolyline(ctx, RIVER, 86, '#d9c48d');
  strokePolyline(ctx, RIVER, 72, '#3793ae');
  strokePolyline(ctx, RIVER, 46, '#45a6c0');
  ctx.save();
  ctx.globalAlpha = 0.5;
  const flow = RIVER.map(([x, y], i) => [x + Math.sin(time * 2 + i * 1.7) * 9, y]);
  strokePolyline(ctx, flow, 5, '#dff6fb', [26, 34]);
  ctx.restore();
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
  // Town plazas: cobbled stone discs the roads run into.
  for (const town of TOWNS) {
    const grad = ctx.createRadialGradient(town.x - 20, town.y - 16, 10, town.x, town.y, 92);
    grad.addColorStop(0, '#f0dcb0');
    grad.addColorStop(1, '#dcc28e');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(town.x, town.y, 86, 64, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(160,125,70,0.4)';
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
    ctx.strokeStyle = 'rgba(140,108,58,0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(town.x, town.y, 86, 64, 0, 0, 6.29); ctx.stroke();
    ctx.fillStyle = 'rgba(160,125,70,0.35)';
    ctx.beginPath(); ctx.ellipse(town.x, town.y, 26, 19, 0, 0, 6.29); ctx.fill();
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
