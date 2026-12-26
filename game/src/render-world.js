// SALT & PINE in true 3D: a hand-written low-poly renderer.
// Real geometry, perspective projection, painter depth sort and
// per-face sun lighting — no engine, no external assets, and the
// exact same code path in the browser and in Node screenshots.
// World x/y from world-gen become ground-plane x/z; height is a
// visual heightfield flattened under roads, towns and towers so
// gameplay (road corridor, collision, quests) is untouched.
import { VIEW_W, VIEW_H, lightingAt, fogProfileAt } from './config.js';
import {
  TOWNS, TOWERS, LANDMARKS, ROADS, RIVERS, DOCK, TOWN_LANES, LAKES, ISLANDS, SEA_ROUTE, REEFS, ROAD_OBSTACLES, MAINLAND_DX,
  biomeAt, roadDistance, coastX, lakeFactor, riverDistance, nearestIslandFactor,
} from './world-gen.js';
import { paintBiomeAt, biomeColor } from './terrain.js';
import { drawLabel } from './entities.js';
import { drawHud } from './render-hud.js';
import { currentObjective } from './quests.js';
import { daylight } from './state.js';
import { clamp, dist, hash2, valueNoise } from './random.js';
import { selectedCharacter } from './title.js';
import { waveDisplacement, waveHeightAt, waveScale, sampleBuoyancy } from './waves.js';

// World scale (Gemini-agreed, zhi: proportion still too big):
// 24 units = 1 m, entities scaled 0.70 overall — person 1.26 m,
// pine 5.29 m, tower 7.06 m; houses raised to >=3x person (zhi).
// reads small against pines and towers instead of towering over them.
const M = 24;
const PERSON_M = 1.26, PINE_M = 5.29, TOWER_M = 7.06; // houses 3.95-4.85 m (HOUSE_STYLE)

const rgbCache = new Map();
function hexRgb(hex) {
  let rgb = rgbCache.get(hex);
  if (!rgb) {
    const n = parseInt(hex.slice(1), 16);
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, rgb);
  }
  return rgb;
}
// Fill strings are quantized and cached: thousands of faces share a
// few hundred (colour, light, fog) buckets, so the hot path stops
// allocating a fresh rgb() string per face per frame.
const shadeCache = new Map();
function shade(hex, f, fog, fogRgb, warm = 0) {
  const key = `${hex}|${Math.round(f * 24)}|${Math.round(fog * 20)}|${fogRgb[0]},${fogRgb[1]},${fogRgb[2]}|${Math.round(warm * 10)}`;
  let out = shadeCache.get(key);
  if (out) return out;
  let [r, g, b] = hexRgb(hex);
  if (warm > 0.01) { // dawn/dusk sun gilds the faces it touches
    const k = Math.min(0.38, warm);
    r += (255 - r) * k; g += (186 - g) * k * 0.8; b += (110 - b) * k * 0.55;
  }
  const m = (v, fv) => Math.round(clamp(v * f, 0, 255) * (1 - fog) + fv * fog);
  out = `rgb(${m(r, fogRgb[0])},${m(g, fogRgb[1])},${m(b, fogRgb[2])})`;
  if (shadeCache.size > 6000) shadeCache.clear();
  shadeCache.set(key, out);
  return out;
}

// ---- Procedural tileable textures (zhi: 整素材图) ----------------
// Every material is drawn by code into a 128px seamless tile —
// grass blades, meadow flowers, needle litter, sand ripples, snow
// sparkle + ice cracks, water wave arcs + glitter, wood planks +
// grain, stone courses, roof tile rows, salt polygons + crystal
// sparkle, plaster cracks, dirt-road pebbles. The tile is a detail
// layer (transparent base, coloured strokes) pattern-filled over
// the face's lit/fogged base colour, mapped by the face's own UVs
// through an affine pattern transform, so texture rides the 3D
// surface in the browser and in Node screenshots alike. No image
// files, no network, no engine.
const TEX = 128;
const TEX_SCALE = { // world units per tile repeat
  grass: 85, meadow: 85, needle: 80, sand: 120, snow: 120,
  water: 100, wood: 42, stone: 52, roof: 56, salt: 100,
  plaster: 44, dirt: 95, paving: 64, foam: 72,
};
const TEX_ALPHA = {
  grass: 0.95, meadow: 0.95, needle: 0.9, sand: 0.85, snow: 0.9,
  water: 0.8, wood: 0.55, stone: 0.8, roof: 0.95, salt: 0.9,
  plaster: 0.32, dirt: 0.72, paving: 0.96, foam: 0.9,
};
function makeTileCanvas(ctx) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = TEX; c.height = TEX; return c;
  }
  return new ctx.canvas.constructor(TEX, TEX); // Node @napi-rs/canvas
}
// Draw a motif at all 9 wrap offsets so tiles seam invisibly.
function wrapped(g, fn) {
  for (const dx of [-TEX, 0, TEX]) for (const dy of [-TEX, 0, TEX]) fn(dx, dy);
}
function paintTile(kind, g) {
  const R = (i, seed) => hash2(i * 7 + seed, seed * 13 + i, 401 + seed);
  g.lineCap = 'round';
  if (kind === 'grass' || kind === 'meadow' || kind === 'needle') {
    for (let i = 0; i < 7; i++) wrapped(g, (dx, dy) => { // soft ground patches
      g.fillStyle = i % 2 ? 'rgba(18,52,26,0.10)' : 'rgba(255,246,190,0.07)';
      g.beginPath();
      g.ellipse(dx + R(i, 1) * TEX, dy + R(i, 2) * TEX, 22 + R(i, 3) * 26, 13 + R(i, 4) * 15, R(i, 5) * 3, 0, 6.29);
      g.fill();
    });
    const bladeCols = kind === 'needle'
      ? ['rgba(96,70,38,0.75)', 'rgba(52,110,66,0.7)', 'rgba(24,60,36,0.8)', 'rgba(140,110,60,0.6)']
      : ['rgba(30,92,36,0.75)', 'rgba(120,190,90,0.7)', 'rgba(190,230,140,0.65)', 'rgba(46,120,44,0.75)'];
    for (let i = 0; i < 160; i++) wrapped(g, (dx, dy) => {
      const x = dx + R(i, 11) * TEX, y = dy + R(i, 12) * TEX;
      const lean = (R(i, 13) - 0.5) * 6, h = 5.5 + R(i, 14) * 6.5;
      g.strokeStyle = bladeCols[i % 4]; g.lineWidth = 1.9;
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + lean * 0.4, y - h * 0.6, x + lean, y - h); g.stroke();
    });
  } else if (kind === 'sand' || kind === 'dirt') {
    for (let i = 0; i < 6; i++) wrapped(g, (dx, dy) => {
      g.fillStyle = i % 2 ? 'rgba(160,100,44,0.14)' : 'rgba(255,240,200,0.13)';
      g.beginPath();
      g.ellipse(dx + R(i, 31) * TEX, dy + R(i, 32) * TEX, 30 + R(i, 33) * 24, 12 + R(i, 34) * 10, 0.2, 0, 6.29);
      g.fill();
    });
    // wind ripples: integer-period sine rows tile seamlessly
    for (let row = 0; row < 6; row++) {
      const rip = kind === 'dirt' ? 0.4 : 0.72;
      for (const [off, col, w] of [[0, `rgba(255,244,205,${0.55 * rip})`, 2.4], [4, `rgba(178,118,52,${0.42 * rip})`, 2]]) {
        g.strokeStyle = col; g.lineWidth = w; g.beginPath();
        for (let x = 0; x <= TEX; x += 4) {
          const y = row * 22 + 8 + off + Math.sin((x / TEX) * Math.PI * 4 + row * 2.1) * 3.6;
          if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    for (let i = 0; i < 70; i++) wrapped(g, (dx, dy) => { // grains / pebbles
      g.fillStyle = i % 3 ? 'rgba(150,96,44,0.5)' : 'rgba(255,250,230,0.65)';
      g.beginPath();
      g.arc(dx + R(i, 41) * TEX, dy + R(i, 42) * TEX, kind === 'dirt' ? 1.4 + R(i, 43) * 2.2 : 1.3, 0, 6.29);
      g.fill();
    });
  } else if (kind === 'snow') {
    for (let i = 0; i < 6; i++) wrapped(g, (dx, dy) => {
      g.fillStyle = i % 2 ? 'rgba(150,196,230,0.30)' : 'rgba(255,255,255,0.35)';
      g.beginPath();
      g.ellipse(dx + R(i, 51) * TEX, dy + R(i, 52) * TEX, 26 + R(i, 53) * 22, 11 + R(i, 54) * 9, R(i, 55) * 2, 0, 6.29);
      g.fill();
    });
    for (let i = 0; i < 5; i++) wrapped(g, (dx, dy) => { // ice cracks
      let x = dx + R(i, 61) * TEX, y = dy + R(i, 62) * TEX;
      g.strokeStyle = 'rgba(90,167,214,0.65)'; g.lineWidth = 1.9; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += 9 + R(i * 4 + k, 63) * 12; y += (R(i * 4 + k, 64) - 0.35) * 15; g.lineTo(x, y); }
      g.stroke();
    });
    for (let i = 0; i < 30; i++) wrapped(g, (dx, dy) => { // sparkle
      const x = dx + R(i, 71) * TEX, y = dy + R(i, 72) * TEX, r = 1.6 + R(i, 73) * 2.6;
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(x - r, y); g.lineTo(x + r, y); g.moveTo(x, y - r); g.lineTo(x, y + r); g.stroke();
    });
  } else if (kind === 'water') {
    for (let i = 0; i < 6; i++) wrapped(g, (dx, dy) => {
      g.fillStyle = i % 2 ? 'rgba(10,70,96,0.09)' : 'rgba(140,225,240,0.07)';
      g.beginPath();
      g.ellipse(dx + R(i, 81) * TEX, dy + R(i, 82) * TEX, 34 + R(i, 83) * 26, 12 + R(i, 84) * 9, 0.1, 0, 6.29);
      g.fill();
    });
    for (let i = 0; i < 38; i++) wrapped(g, (dx, dy) => { // wave arcs
      const x = dx + R(i, 91) * TEX, y = dy + R(i, 92) * TEX, r = 5.5 + R(i, 93) * 9;
      g.strokeStyle = i % 3 ? 'rgba(200,240,250,0.27)' : 'rgba(255,255,255,0.42)';
      g.lineWidth = 1.8; g.beginPath();
      g.arc(x, y, r, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    });
    for (let i = 0; i < 30; i++) wrapped(g, (dx, dy) => { // sun glitter dashes
      const x = dx + R(i, 101) * TEX, y = dy + R(i, 102) * TEX;
      g.strokeStyle = i % 4 ? 'rgba(255,240,190,0.4)' : 'rgba(255,255,255,0.6)';
      g.lineWidth = 2.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 7 + R(i, 103) * 11, y); g.stroke();
    });
    // Long current streaks along +u: on river ribbons u runs
    // downstream, so these read as flow lines, not surface noise.
    for (let i = 0; i < 18; i++) wrapped(g, (dx, dy) => {
      const y = dy + R(i, 105) * TEX, len = 26 + R(i, 106) * 42;
      const x = dx + R(i, 107) * TEX;
      g.strokeStyle = i % 3 ? 'rgba(215,245,252,0.34)' : 'rgba(255,255,255,0.5)';
      g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len / 2, y + (R(i, 108) - 0.5) * 7, x + len, y);
      g.stroke();
    });
  } else if (kind === 'wood') {
    for (let plank = 0; plank < 4; plank++) {
      const y0 = plank * 32;
      g.fillStyle = plank % 2 ? 'rgba(90,58,28,0.16)' : 'rgba(255,226,170,0.12)';
      g.fillRect(0, y0, TEX, 32);
      g.fillStyle = 'rgba(52,34,16,0.85)'; g.fillRect(0, y0, TEX, 2.6); // seam
      g.fillStyle = 'rgba(255,232,190,0.4)'; g.fillRect(0, y0 + 2.6, TEX, 1.6);
      const joint = ((plank * 53) % 128); // staggered butt joint
      g.fillStyle = 'rgba(52,34,16,0.7)'; g.fillRect(joint, y0, 2.4, 32);
      for (let i = 0; i < 5; i++) { // grain: integer-period waves
        g.strokeStyle = i % 2 ? 'rgba(70,44,20,0.5)' : 'rgba(255,224,170,0.35)';
        g.lineWidth = 1.6; g.beginPath();
        for (let x = 0; x <= TEX; x += 4) {
          const y = y0 + 6 + i * 5.4 + Math.sin((x / TEX) * Math.PI * 6 + plank * 3 + i * 1.7) * 1.8;
          if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
      wrapped(g, (dx, dy) => { // knot
        const x = dx + R(plank, 111) * TEX, y = dy + y0 + 9 + R(plank, 112) * 15;
        g.strokeStyle = 'rgba(60,38,18,0.75)'; g.lineWidth = 1.8;
        g.beginPath(); g.ellipse(x, y, 4.6, 3.2, 0.2, 0, 6.29); g.stroke();
        g.fillStyle = 'rgba(60,38,18,0.8)';
        g.beginPath(); g.ellipse(x, y, 1.8, 1.3, 0.2, 0, 6.29); g.fill();
      });
    }
  } else if (kind === 'stone' || kind === 'plaster') {
    if (kind === 'stone') {
      for (let row = 0; row < 4; row++) {
        const y0 = row * 32, off = row % 2 ? 32 : 0;
        g.fillStyle = 'rgba(40,46,54,0.55)'; g.fillRect(0, y0, TEX, 2.6);
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y0 + 2.6, TEX, 1.6);
        for (let colI = -1; colI < 3; colI++) {
          const x0 = off + colI * 64;
          g.fillStyle = (row + colI) % 2 ? 'rgba(30,38,46,0.13)' : 'rgba(255,255,255,0.10)';
          g.fillRect(x0, y0, 64, 32);
          g.fillStyle = 'rgba(40,46,54,0.5)'; g.fillRect(x0, y0, 2.6, 32);
        }
      }
    } else {
      for (let i = 0; i < 8; i++) wrapped(g, (dx, dy) => {
        g.fillStyle = i % 2 ? 'rgba(150,128,96,0.13)' : 'rgba(255,255,255,0.16)';
        g.beginPath();
        g.ellipse(dx + R(i, 121) * TEX, dy + R(i, 122) * TEX, 24 + R(i, 123) * 22, 15 + R(i, 124) * 13, R(i, 125) * 3, 0, 6.29);
        g.fill();
      });
      for (let i = 0; i < 7; i++) wrapped(g, (dx, dy) => { // salt streaks running down
        const x = dx + R(i, 131) * TEX, y = dy + R(i, 132) * TEX;
        g.fillStyle = 'rgba(250,244,224,0.28)';
        g.beginPath(); g.ellipse(x, y + 13, 3.4 + R(i, 133) * 3, 15 + R(i, 134) * 12, 0, 0, 6.29); g.fill();
      });
    }
    for (let i = 0; i < 6; i++) wrapped(g, (dx, dy) => { // cracks
      let x = dx + R(i, 141) * TEX, y = dy + R(i, 142) * TEX;
      g.strokeStyle = 'rgba(52,48,44,0.30)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 3; k++) { x += (R(i * 3 + k, 143) - 0.5) * 22; y += 8 + R(i * 3 + k, 144) * 11; g.lineTo(x, y); }
      g.stroke();
    });
    for (let i = 0; i < 60; i++) wrapped(g, (dx, dy) => {
      g.fillStyle = i % 2 ? 'rgba(40,44,50,0.35)' : 'rgba(255,255,255,0.4)';
      g.beginPath(); g.arc(dx + R(i, 151) * TEX, dy + R(i, 152) * TEX, 1.3, 0, 6.29); g.fill();
    });
  } else if (kind === 'roof') {
    const rowH = TEX / 6;
    for (let row = 0; row < 6; row++) {
      const y0 = row * rowH, off = row % 2 ? 16 : 0;
      g.fillStyle = row % 2 ? 'rgba(60,26,16,0.15)' : 'rgba(255,220,180,0.10)';
      g.fillRect(0, y0, TEX, rowH);
      for (let colI = -1; colI < 5; colI++) { // scalloped tile bottoms
        const x0 = off + colI * 32;
        g.strokeStyle = 'rgba(56,28,18,0.75)'; g.lineWidth = 2.6;
        g.beginPath(); g.arc(x0 + 16, y0 + rowH - 7, 15, Math.PI * 0.08, Math.PI * 0.92); g.stroke();
        g.strokeStyle = 'rgba(255,230,196,0.5)'; g.lineWidth = 1.8;
        g.beginPath(); g.arc(x0 + 16, y0 + rowH - 10.5, 15, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
        g.fillStyle = 'rgba(56,28,18,0.55)'; g.fillRect(x0, y0, 2.2, rowH);
      }
      g.fillStyle = 'rgba(40,20,12,0.5)'; g.fillRect(0, y0 + rowH - 2.4, TEX, 2.4);
    }
    for (let i = 0; i < 8; i++) wrapped(g, (dx, dy) => { // salt crust on tiles
      g.fillStyle = 'rgba(250,244,224,0.42)';
      g.beginPath();
      g.ellipse(dx + R(i, 161) * TEX, dy + R(i, 162) * TEX, 7 + R(i, 163) * 11, 3.6 + R(i, 164) * 5, R(i, 165) * 2, 0, 6.29);
      g.fill();
    });
  } else if (kind === 'paving') {
    // Town ground slabs (zhi: 小镇铺地砖): complete 64x32 stone
    // slabs in offset courses, dark grout, bevel light, speckle.
    // Opaque enough that no biome triangle shows through gaps.
    for (let row = 0; row < 4; row++) {
      const y0 = row * 32, off = row % 2 ? 32 : 0;
      for (let colI = -1; colI < 3; colI++) {
        const x0 = off + colI * 64;
        const tone = ((row * 3 + colI) % 3 + 3) % 3;
        g.fillStyle = ['rgba(255,252,240,0.20)', 'rgba(120,96,64,0.10)', 'rgba(70,58,42,0.16)'][tone];
        g.fillRect(x0, y0, 64, 32);
        g.fillStyle = 'rgba(255,255,255,0.38)'; g.fillRect(x0 + 2, y0 + 2, 60, 2);
        g.fillStyle = 'rgba(60,48,34,0.28)'; g.fillRect(x0 + 2, y0 + 27, 60, 3);
      }
      g.fillStyle = 'rgba(66,54,40,0.52)'; g.fillRect(0, y0, TEX, 3);
      for (let colI = -1; colI < 3; colI++) {
        g.fillRect((row % 2 ? 32 : 0) + colI * 64, y0, 3, 32);
      }
    }
    for (let i = 0; i < 90; i++) wrapped(g, (dx, dy) => {
      g.fillStyle = i % 2 ? 'rgba(80,66,48,0.35)' : 'rgba(255,255,255,0.42)';
      g.beginPath(); g.arc(dx + R(i, 191) * TEX, dy + R(i, 192) * TEX, 1.25, 0, 6.29); g.fill();
    });
  } else if (kind === 'foam') {
    // Shore foam: bubble clusters + lacy arcs, mostly white so the
    // translucent ribbon reads as breaking water over the shallows.
    for (let i = 0; i < 46; i++) wrapped(g, (dx, dy) => {
      const x = dx + R(i, 201) * TEX, y = dy + R(i, 202) * TEX;
      const r = 2.2 + R(i, 203) * 5.2;
      g.strokeStyle = i % 3 ? 'rgba(255,255,255,0.85)' : 'rgba(205,242,248,0.8)';
      g.lineWidth = 1.7;
      g.beginPath(); g.arc(x, y, r, R(i, 204) * 3, R(i, 204) * 3 + 3.6); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.arc(x, y, r * 0.34, 0, 6.29); g.fill();
    });
    for (let i = 0; i < 7; i++) wrapped(g, (dx, dy) => {
      g.fillStyle = 'rgba(255,255,255,0.20)';
      g.beginPath();
      g.ellipse(dx + R(i, 211) * TEX, dy + R(i, 212) * TEX, 24 + R(i, 213) * 20, 7 + R(i, 214) * 6, 0.15, 0, 6.29);
      g.fill();
    });
  } else if (kind === 'salt') {
    for (let i = 0; i < 9; i++) wrapped(g, (dx, dy) => { // salt polygons
      const cx = dx + R(i, 171) * TEX, cy = dy + R(i, 172) * TEX;
      const rx = 17 + R(i, 173) * 15, ry = rx * (0.62 + R(i, 174) * 0.25);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.30)' : 'rgba(232,220,192,0.26)';
      g.strokeStyle = 'rgba(176,152,104,0.7)'; g.lineWidth = 2.2;
      g.beginPath();
      for (let pI = 0; pI < 6; pI++) {
        const a = pI * 1.047 + R(i, 175) * 2;
        const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
        if (pI === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.fill(); g.stroke();
    });
    for (let i = 0; i < 40; i++) wrapped(g, (dx, dy) => { // crystal sparkle diamonds
      const x = dx + R(i, 181) * TEX, y = dy + R(i, 182) * TEX, r = 2 + R(i, 183) * 3.4;
      g.fillStyle = i % 3 ? 'rgba(255,255,255,0.9)' : 'rgba(190,240,235,0.85)';
      g.beginPath();
      g.moveTo(x, y - r); g.lineTo(x + r * 0.55, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.55, y);
      g.closePath(); g.fill();
    });
  }
}
const tileCache = new Map();
const patternCache = new WeakMap(); // ctx -> Map(kind -> CanvasPattern)
function texturePattern(ctx, kind) {
  let byKind = patternCache.get(ctx);
  if (!byKind) { byKind = new Map(); patternCache.set(ctx, byKind); }
  let pat = byKind.get(kind);
  if (pat) return pat;
  let tile = tileCache.get(kind);
  if (!tile) {
    tile = makeTileCanvas(ctx);
    paintTile(kind, tile.getContext('2d'));
    tileCache.set(kind, tile);
  }
  pat = ctx.createPattern(tile, 'repeat');
  byKind.set(kind, pat);
  return pat;
}


export 
// 16x16 pixel sprites for Minecraft-style cross planes (zhi:
// 交叉面片像素花、草丛). '.' = transparent cutout.
const FLOWER_MAP = [
  '....PPP..PPP....',
  '...PpPPPPPPpP...',
  '..PPPPYYYYPPPP..',
  '..PpPYYYYYYPpP..',
  '...PPYYYYYYPP...',
  '....PpPPPPpP....',
  '.....PPPPPP.....',
  '.......GG.......',
  '..L....GG....L..',
  '.LLL...GG...LLL.',
  '..LLL..GG..LLL..',
  '....L..GG..L....',
  '.......GG.......',
  '.......GG.......',
  '......gGGg......',
  '.....gg..gg.....',
];
const GRASS_MAP = [
  '..G....g....G...',
  '..G...gG...GG...',
  '..GG..G....G....',
  '...G..G...G..g..',
  '...G.gG..G...g..',
  '....G.G.G....g..',
  '.g..GGGG....g...',
  '.g...GGG...g....',
  '..g..GGG..gG....',
  '..gG.GGG.gG.....',
  '...gGGGGgG......',
  '....GGGGG.......',
  '....gGGGg.......',
  '.....GGG........',
  '....gGGGg.......',
  '...gg...gg......',
];
const SPRITE_PALETTES = {
  'flower-pink':   { P: '#F2A7C3', p: '#D97CA6', Y: '#F6D365', G: '#3E7D34', g: '#2C5C26', L: '#4E9440' },
  'flower-yellow': { P: '#F6D365', p: '#E0A93E', Y: '#B3542E', G: '#3E7D34', g: '#2C5C26', L: '#4E9440' },
  'flower-white':  { P: '#FFFFFF', p: '#D8DDE2', Y: '#F2B33D', G: '#3E7D34', g: '#2C5C26', L: '#4E9440' },
  'flower-purple': { P: '#C99AE0', p: '#9A6BC0', Y: '#F6D365', G: '#3E7D34', g: '#2C5C26', L: '#4E9440' },
  'flower-red':    { P: '#E86A5A', p: '#C04434', Y: '#FFE9A8', G: '#3E7D34', g: '#2C5C26', L: '#4E9440' },
  'grass-tuft':    { G: '#5E9C46', g: '#3E7D34' },
  'grass-dry':     { G: '#B8A84E', g: '#8A7D34' },
};
const spriteCache = new Map();
function spriteCanvas(ctx, kind) {
  let img = spriteCache.get(kind);
  if (img) return img;
  const pal = SPRITE_PALETTES[kind];
  if (!pal) return null;
  if (typeof document !== 'undefined') {
    img = document.createElement('canvas'); img.width = 16; img.height = 16;
  } else img = new ctx.canvas.constructor(16, 16);
  const g = img.getContext('2d');
  const map = kind.startsWith('grass') ? GRASS_MAP : FLOWER_MAP;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const col = pal[map[y][x]];
    if (!col) continue;
    g.fillStyle = col; g.fillRect(x, y, 1, 1);
  }
  spriteCache.set(kind, img);
  return img;
}

function heightAt(x, y) {
  const biome = biomeAt(x, y);
  if (biome === 'ocean' || biome === 'lake' || biome === 'river') return -7;
  let h = (valueNoise(x / 620, y / 620, 7) - 0.42) * 54
    + (valueNoise(x / 210, y / 210, 13) - 0.5) * 15;
  if (biome === 'snow') h += 30;
  if (biome === 'desert') {
    // Rolling dune ridges + smaller ripple swells (zhi: 沙丘起伏波纹)
    h += 16 * Math.sin(x * 0.0042 + y * 0.0016 + Math.sin(y * 0.0011) * 1.4)
      + 7 * Math.sin(x * 0.011 - y * 0.0038) + 12;
  }
  if (biome === 'forest') h += 10;
  if (biome === 'beach' || biome === 'shore') h = Math.min(h, 4);
  const isle = nearestIslandFactor(x, y);
  if (isle < 1) h = 3 + Math.pow(1 - isle, 1.35) * 52 + (valueNoise(x / 180, y / 180, 29) - 0.5) * 7;
  const rd = roadDistance(x, y);
  let flat = clamp((rd - 30) / 130, 0, 1);
  for (const t of TOWNS) {
    // Paved town ground is dead flat (zhi: 铺了地砖不应该平坦吗):
    // the flat covers every house, lane and plaza in the plan
    // (houses reach ~360 from centre), then eases back to hills.
    if (t.id === 'brinehaven') { // long shore strip: elliptical flat
      const e = Math.hypot((x - t.x - 60) / 520, (y - t.y) / 720);
      flat = Math.min(flat, clamp((e - 0.95) / 0.5, 0, 1));
    } else flat = Math.min(flat, clamp((dist(x, y, t.x, t.y) - 430) / 300, 0, 1));
  }
  for (const t of TOWERS) flat = Math.min(flat, clamp((dist(x, y, t.x, t.y) - 130) / 200, 0, 1));
  flat = Math.min(flat, clamp((dist(x, y, DOCK.x, DOCK.y) - 120) / 180, 0, 1));
  return h * flat + 2 + (1 - flat) * 3; // town datum z=5, paving sits on it
}

function cameraPose(state) {
  // GPT image review (zhi: back view sat too high / top-down):
  // pitch lowered to 10 deg in normal play and 8 deg for the cover
  // framing, camera pulled back so the back no longer steals the
  // subject (tower/town ahead), and the frame shifted up so the
  // horizon sits at 27.8% of screen height (200/720). Horizontal
  // offset stays 0 — square behind the character's back. Wheel
  // zoom scales distance and height together, keeping the pitch.
  const p = state.player;
  const yaw = state.camera.yaw != null ? state.camera.yaw : (state.camera.angle || 0) - Math.PI / 2;
  const zoom = state.camera.zoom || 1.65;
  const pitchDeg = state.camera.pitchDeg != null ? state.camera.pitchDeg : 10;
  const pitch = pitchDeg * Math.PI / 180;
  // Title screen: the opening cinematic orbits a tower instead of
  // riding behind the surveyor (focus set by title.js).
  const cinematic = state.screen === 'title' && state.camera.focusX != null;
  const rig = cinematic
    ? { dist: state.camera.distM || 16.5, target: 3.1 }
    : p.mode === 'beast'
      // Critique pass: rider read too small in the cover frame —
      // pull the beast rig in ~22% so rider+mount fill the lower
      // centre, town/tower still open ahead on the right.
      ? { dist: 7.3, target: 1.42 }
      : p.mode === 'boat'
        ? { dist: 9.7, target: 1.6 }
        : { dist: 5.5, target: 0.95 };
  const k = 1.65 / zoom;
  const back = rig.dist * M * k;
  const tx = cinematic ? state.camera.focusX : p.x;
  const ty = cinematic ? state.camera.focusY : p.y;
  const ground = heightAt(tx, ty);
  const tz = ground + rig.target * M;
  const cx = tx - Math.cos(yaw) * back;
  const cy = ty - Math.sin(yaw) * back;
  // No house-lift: occluders fade instead, so the back view and
  // pitch never break. Only terrain clearance keeps us above ground.
  const cz = Math.max(tz + Math.tan(pitch) * back, heightAt(cx, cy) + 13);
  // Frame shift: principal point above centre puts the horizon at
  // 27.8% (200px) for the pitch in use — cover 8 deg -> frameY 308,
  // normal 10 deg -> frameY 336, both horizonY = 200.
  const focal = (VIEW_H / 2) / Math.tan((50 * Math.PI / 180) / 2);
  const frameY = state.camera.frameY != null
    ? state.camera.frameY
    : VIEW_H * 0.278 + focal * Math.tan(pitch);
  const horizonY = frameY - focal * Math.tan(pitch);
  // Side-offset composition (Gemini image review): the surveyor
  // sits left of centre (43.5% across) instead of dead-centre on
  // the road, so the road, town and tower ahead open up on the
  // right two-thirds. Still square behind the back — only the
  // principal point moves. Title cinematic keeps its own framing.
  const frameX = state.camera.frameX != null
    ? state.camera.frameX
    : cinematic ? VIEW_W / 2 : VIEW_W * 0.435;
  return { yaw, tx, ty, tz, cx, cy, cz, pitchDeg, frameY, horizonY, frameX };
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return { d: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t };
}

// Foreground occluders between camera and player fade out instead
// of clipping through the view.
function occluderAlpha(scene, x, y, radius, faded) {
  const pose = scene.proj.pose;
  const { d, t } = segDist(x, y, pose.cx, pose.cy, pose.tx, pose.ty);
  return d < radius && t > 0.04 && t < 0.94 ? faded : 1;
}

function makeProjector(pose) {
  const fx = pose.tx - pose.cx, fy = pose.ty - pose.cy, fz = pose.tz - pose.cz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  const f = [fx / fl, fy / fl, fz / fl];
  let r = [f[1], -f[0], 0];
  const rl = Math.hypot(r[0], r[1]) || 1; r = [r[0] / rl, r[1] / rl, 0];
  const u = [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
  const focal = (VIEW_H / 2) / Math.tan((50 * Math.PI / 180) / 2); // fov 50
  return {
    pose, f, r, u, focal,
    toCam(x, y, z) {
      const dx = x - pose.cx, dy = y - pose.cy, dz = z - pose.cz;
      return [
        dx * r[0] + dy * r[1] + dz * r[2],
        dx * u[0] + dy * u[1] + dz * u[2],
        dx * f[0] + dy * f[1] + dz * f[2],
      ];
    },
    toScreen(c) {
      return [(pose.frameX != null ? pose.frameX : VIEW_W / 2) + (c[0] / c[2]) * focal, (pose.frameY != null ? pose.frameY : VIEW_H / 2) - (c[1] / c[2]) * focal, c[2]];
    },
  };
}

class Scene {
  constructor(state, proj) {
    this.state = state; this.proj = proj; this.faces = []; this.time = state.time;
    const day = daylight(state.dayT);
    this.day = day;
    const sunA = -2.25 + state.dayT * 1.1;
    this.sun = [Math.cos(sunA) * 0.72, Math.sin(sunA) * 0.72, 0.42 + day * 0.62];
    const sl = Math.hypot(...this.sun); this.sun = this.sun.map((v) => v / sl);
    // Five lighting sets (dawn/morning/noon/dusk/night) drive
    // ambient + fog; drawSky reads the same set for the sky.
    this.dusk = clamp(1 - Math.abs(day - 0.45) * 2.6, 0, 1);
    this.lighting = lightingAt(state.dayT);
    this.ambient = this.lighting.ambient;
    this.fogRgb = this.lighting.fog;
    // Adaptive fog tier: squall strength ramps in over the last
    // 20 s of the 95 s cycle and holds through the front, so the
    // world visibly closes in before the slowdown lands.
    const cycle = ((state.time % 95) + 95) % 95;
    const squall01 = cycle > 77 ? 1 : Math.max(0, (cycle - 57) / 20);
    this.fogProfile = fogProfileAt(state.dayT, squall01);
  }
  face(pts, color, alpha = 1, opts = {}) {
    const [a, b, c] = pts;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz); if (!nl) return;
    nx /= nl; ny /= nl; nz /= nl;
    const cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    const viewDot = nx * (this.proj.pose.cx - cx) + ny * (this.proj.pose.cy - cy) + nz * (this.proj.pose.cz - cz);
    if (viewDot <= 0 && (alpha >= 1 || (alpha <= 0.5 && !(opts && opts.doubleSided)))) return;
    // Texture UVs from world space, projected on the dominant axis
    // plane so ground, walls and roof slopes all carry the pattern
    // at a constant world scale (v runs down vertical faces).
    const tex = opts.tex || null;
    let uvs = opts.uvs || null;
    if (tex && !uvs) {
      const sc = opts.texScale || TEX_SCALE[tex] || 100;
      const anx = Math.abs(nx), any = Math.abs(ny), anz = Math.abs(nz);
      uvs = pts.map(([x, y, z]) => (anz >= anx && anz >= any)
        ? [x / sc, y / sc]
        : anx >= any ? [y / sc, -z / sc] : [x / sc, -z / sc]);
    }
    if ((tex === 'water' || tex === 'foam') && !opts.noDrift) {
      // Flowing surface: UVs drift with time so waves and foam
      // travel across the water instead of sitting printed on it.
      // River ribbons pass their own downstream UVs + noDrift.
      const fu = this.time * (tex === 'water' ? 0.05 : 0.028);
      const fv = this.time * (tex === 'water' ? 0.02 : -0.036);
      uvs = uvs.map(([u, v]) => [u + fu, v + fv]);
    }
    const cam = pts.map(([x, y, z], i) => {
      const c = this.proj.toCam(x, y, z);
      return uvs ? [c[0], c[1], c[2], uvs[i][0], uvs[i][1]] : c;
    });
    if (cam.every((c) => c[2] > 4600)) return;
    const clipped = [];
    for (let i = 0; i < cam.length; i++) {
      const cur = cam[i], nxt = cam[(i + 1) % cam.length];
      if (cur[2] > 6) clipped.push(cur);
      if ((cur[2] > 6) !== (nxt[2] > 6)) {
        const t = (6 - cur[2]) / (nxt[2] - cur[2]);
        const pt = [cur[0] + (nxt[0] - cur[0]) * t, cur[1] + (nxt[1] - cur[1]) * t, 6];
        if (uvs) pt.push(cur[3] + (nxt[3] - cur[3]) * t, cur[4] + (nxt[4] - cur[4]) * t);
        clipped.push(pt);
      }
    }
    if (clipped.length < 3) return;
    const depth = clipped.reduce((s, p) => s + p[2], 0) / clipped.length + (opts.bias || 0);
    if (depth > 4600) return;
    // Hemisphere term: up-facing surfaces catch sky light, sides
    // fall off — cheap ambient occlusion feel on roofs and crowns.
    // Directional layer: diffuse + a tight sun-facing highlight +
    // dawn/dusk warm gilding on the faces the sun actually touches.
    const sunDot = Math.max(0, nx * this.sun[0] + ny * this.sun[1] + nz * this.sun[2]);
    let lit = this.ambient * (0.82 + 0.30 * Math.max(0, nz) - 0.18 * Math.max(0, -nz))
      + sunDot * (0.28 + this.day * 0.42)
      + Math.pow(sunDot, 3) * (0.10 + this.day * 0.16) * (opts.spec ? 2.2 : 1);
    if (opts.glow) lit = 1.12; // volumetric light ignores face lighting
    // Exponential aerial perspective on the adaptive tier:
    // clear noon stays crisp, golden hour softens, night and the
    // squall front close the world in — never a hard fog wall.
    const fp = this.fogProfile;
    const fog = Math.min(fp.max, 1 - Math.exp(-Math.max(0, depth - fp.start) / fp.density));
    this.faces.push({
      pts: clipped.map((p) => {
        const sp = this.proj.toScreen(p);
        return uvs ? [sp[0], sp[1], sp[2], p[3], p[4]] : sp;
      }),
      depth, alpha, noStroke: !!opts.noStroke, tex, fog, sprite: opts.sprite || null,
      texAlways: !!opts.texAlways,
      fill: shade(color, lit, fog * (opts.glow ? 0.35 : 1), this.fogRgb,
        opts.glow ? 0 : sunDot * this.dusk * 0.85),
    });
  }
  quad(a, b, c, d, color, alpha, opts) { this.face([a, b, c, d], color, alpha, opts); }
  tri(a, b, c, color, alpha, opts) { this.face([a, b, c], color, alpha, opts); }
  box(x, y, z0, w, d, h, color, yaw = 0, topColor = null, alpha = 1, opts) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx, ly, lz) => [x + lx * c - ly * s, y + lx * s + ly * c, z0 + lz];
    const hw = w / 2, hd = d / 2;
    const topOpts = opts && (opts.texTop || opts.tex)
      ? { ...opts, tex: opts.texTop || opts.tex } : opts;
    this.quad(P(-hw, -hd, h), P(hw, -hd, h), P(hw, hd, h), P(-hw, hd, h), topColor || color, alpha, topOpts);
    this.quad(P(-hw, hd, 0), P(hw, hd, 0), P(hw, hd, h), P(-hw, hd, h), color, alpha, opts);
    this.quad(P(hw, -hd, 0), P(-hw, -hd, 0), P(-hw, -hd, h), P(hw, -hd, h), color, alpha, opts);
    this.quad(P(hw, hd, 0), P(hw, -hd, 0), P(hw, -hd, h), P(hw, hd, h), color, alpha, opts);
    this.quad(P(-hw, -hd, 0), P(-hw, hd, 0), P(-hw, hd, h), P(-hw, -hd, h), color, alpha, opts);
  }
  cone(x, y, z0, r, h, color, seg = 7, seed = 0, alpha = 1, tex = null, texScale = null) {
    const apex = [x, y, z0 + h];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2 + seed, a1 = ((i + 1) / seg) * Math.PI * 2 + seed;
      this.tri([x + Math.cos(a0) * r, y + Math.sin(a0) * r, z0],
        [x + Math.cos(a1) * r, y + Math.sin(a1) * r, z0], apex, color, alpha,
        tex ? { tex, texScale: texScale || undefined } : undefined);
    }
  }
  cylinder(x, y, z0, r0, r1, h, color, seg = 8, cap = true, alpha = 1, tex = null, glow = false) {
    const opts = (tex || glow) ? { tex, glow, noStroke: glow, bias: glow ? -180 : 0 } : undefined;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      this.quad(
        [x + Math.cos(a0) * r0, y + Math.sin(a0) * r0, z0],
        [x + Math.cos(a1) * r0, y + Math.sin(a1) * r0, z0],
        [x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, z0 + h],
        [x + Math.cos(a0) * r1, y + Math.sin(a0) * r1, z0 + h], color, alpha, opts);
      if (cap) this.tri([x, y, z0 + h],
        [x + Math.cos(a0) * r1, y + Math.sin(a0) * r1, z0 + h],
        [x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, z0 + h], color, alpha, opts);
    }
  }
  sphere(x, y, z, r, color, alpha = 1, rz = r, seg = 6, tex = null, glow = false) {
    const opts = (tex || glow) ? { tex, glow, noStroke: glow, bias: glow ? -160 : 0 } : undefined;
    const top = [x, y, z + rz], bot = [x, y, z - rz];
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      ring.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]);
    }
    for (let i = 0; i < seg; i++) {
      this.tri(ring[i], ring[(i + 1) % seg], top, color, alpha, opts);
      this.tri(ring[(i + 1) % seg], ring[i], bot, color, alpha, opts);
    }
  }
  // Square-section beam between two points (bent trunk segments,
  // pine branches) — no cones anywhere in the pine model.
  beam(a, b, r, color, alpha = 1) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const dl = Math.hypot(...d) || 1;
    const dn = d.map((v) => v / dl);
    const ref = Math.abs(dn[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [dn[1] * ref[2] - dn[2] * ref[1], dn[2] * ref[0] - dn[0] * ref[2], dn[0] * ref[1] - dn[1] * ref[0]];
    const ul = Math.hypot(...u) || 1; u = u.map((v) => v / ul);
    const v = [dn[1] * u[2] - dn[2] * u[1], dn[2] * u[0] - dn[0] * u[2], dn[0] * u[1] - dn[1] * u[0]];
    const ring = (pt, rr) => [0, 1, 2, 3].map((i) => {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      return [pt[0] + (u[0] * Math.cos(ang) + v[0] * Math.sin(ang)) * rr,
        pt[1] + (u[1] * Math.cos(ang) + v[1] * Math.sin(ang)) * rr,
        pt[2] + (u[2] * Math.cos(ang) + v[2] * Math.sin(ang)) * rr];
    });
    const ra = ring(a, r), rb = ring(b, r * 0.72);
    for (let i = 0; i < 4; i++) {
      this.quad(ra[i], ra[(i + 1) % 4], rb[(i + 1) % 4], rb[i], color, alpha);
    }
  }
  // Flattened needle pad: a thin 8-gon disc stretched along the
  // branch, jagged rim, air between layers — never a cone/pyramid.
  pad(x, y, z, ang, len, wid, thick, color, alpha = 1, seg = 8, underside = true) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const ring = (zz, k) => {
      const pts = [];
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const jag = 0.82 + ((i * 37) % 5) * 0.09;
        const lx = Math.cos(a) * len * jag * k, ly = Math.sin(a) * wid * jag * k;
        pts.push([x + lx * c - ly * s, y + lx * s + ly * c, zz]);
      }
      return pts;
    };
    const top = ring(z + thick, 0.92), bot = ring(z - thick, 1);
    for (let i = 0; i < seg; i++) {
      const n = (i + 1) % seg;
      this.quad(bot[i], bot[n], top[n], top[i], color, alpha);
      this.tri([x, y, z + thick * 1.7], top[i], top[n], color, alpha);
      if (underside) this.tri([x, y, z - thick * 1.4], bot[n], bot[i], color, alpha);
    }
  }
  // Solid canopy cluster: overlapping flattened low-poly spheres so
  // a crown reads as volume, not a flat pad, from the back view.
  cluster(x, y, z, r, color, alpha = 1, seed = 0) {
    const offs = [[0, 0, 0.35, 1], [-0.58, 0.16, -0.08, 0.7], [0.58, -0.12, -0.02, 0.74],
      [0, 0, 0.8, 0.62]];
    offs.forEach(([ox, oy, oz, k], i) => {
      const a = seed * 6.28 + i * 1.13;
      this.sphere(x + (ox * Math.cos(a) - oy * Math.sin(a)) * r,
        y + (ox * Math.sin(a) + oy * Math.cos(a)) * r,
        z + oz * r * 0.55, r * k, color, alpha, r * k * 0.62, 5);
    });
  }
  // Soft contact shadow: a dark octagon hugging the ground,
  // offset away from the sun, so things sit in the world.
  shadow(x, y, z, r, alpha = 0.20) {
    // Two layers: a wide soft penumbra thrown away from the sun
    // plus a tight dark contact core, so things sit in the world.
    const k = 0.35 + this.day * 0.75;
    for (const [rr, aa, off] of [[r * 1.45, alpha * 0.42, 0.85], [r, alpha, 0.5]]) {
      const ox = -this.sun[0] * rr * off, oy = -this.sun[1] * rr * off;
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        pts.push([x + ox + Math.cos(a) * rr, y + oy + Math.sin(a) * rr * 0.82, z + 1.6]);
      }
      for (let i = 0; i < 8; i++) {
        this.tri([x + ox, y + oy, z + 1.6], pts[i], pts[(i + 1) % 8],
          '#0C201A', Math.min(0.5, aa * k), { bias: 320, noStroke: true });
      }
    }
  }
  // Warm pool of light on the ground under a lit tower / lamp.
  glowDisc(x, y, z, r, color, alpha) {
    for (const [rr, aa] of [[r, alpha * 0.45], [r * 0.55, alpha]]) {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.85, z + 2.2]);
      }
      for (let i = 0; i < 10; i++) {
        this.tri([x, y, z + 2.2], pts[i], pts[(i + 1) % 10], color, aa,
          { bias: 300, noStroke: true, glow: true });
      }
    }
  }
  // Volumetric light shaft: two crossed translucent wedges (a
  // vertical and a horizontal plane) widening away from the lamp,
  // so the beam has body from every camera angle.
  beamShaft(x, y, z, ang, len, r0, r1, color, alpha) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const px = -dy, py = dx;
    const ex = x + dx * len, ey = y + dy * len;
    const opts = { bias: -240, noStroke: true, glow: true, doubleSided: true };
    this.quad([x, y, z - r0], [ex, ey, z - r1], [ex, ey, z + r1], [x, y, z + r0],
      color, alpha, opts);
    this.quad([x - px * r0, y - py * r0, z], [ex - px * r1, ey - py * r1, z],
      [ex + px * r1, ey + py * r1, z], [x + px * r0, y + py * r0, z],
      color, alpha * 0.7, opts);
    this.quad([x, y, z - r0 * 0.45], [ex, ey, z - r1 * 0.45],
      [ex, ey, z + r1 * 0.45], [x, y, z + r0 * 0.45], color, alpha * 0.8, opts);
  }
  draw(ctx) {
    this.faces.sort((a, b) => b.depth - a.depth);
    for (const f of this.faces) {
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (const [sx, sy] of f.pts) {
        if (sx < minX) minX = sx; if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy; if (sy > maxY) maxY = sy;
      }
      if (maxX < -40 || minX > VIEW_W + 40 || maxY < -40 || minY > VIEW_H + 40) continue;
      if (f.sprite) { this.drawSprite(ctx, f); continue; }
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = f.fill;
      ctx.beginPath();
      ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
      ctx.closePath(); ctx.fill();
      // Procedural texture detail over the lit base colour. LOD:
      // only faces big enough on screen and not lost in fog, so
      // the pattern pass stays a small slice of frame time.
      const area = (maxX - minX) * (maxY - minY);
      if (f.tex && f.alpha > 0.5 && (f.texAlways || (area > 900 && f.depth < 1450))) {
        this.fillTexture(ctx, f);
      }
      if (!f.noStroke && f.alpha >= 0.5 && area > 700) { ctx.strokeStyle = f.fill; ctx.lineWidth = 1.2; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  drawSprite(ctx, f) {
    // Minecraft-style cross-plane sprite: 16x16 pixel art, alpha
    // cutout, nearest-neighbour, affine-mapped onto the quad.
    const pts = f.pts;
    if (pts.length < 4 || !pts[0][3] && pts[0][3] !== 0) return;
    const [p0, p1, p3] = [pts[0], pts[1], pts[3]];
    const du1 = (p1[3] - p0[3]) * 16, dv1 = (p1[4] - p0[4]) * 16;
    const du2 = (p3[3] - p0[3]) * 16, dv2 = (p3[4] - p0[4]) * 16;
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-6) return;
    const dx1 = p1[0] - p0[0], dy1 = p1[1] - p0[1];
    const dx2 = p3[0] - p0[0], dy2 = p3[1] - p0[1];
    const a = (dx1 * dv2 - dx2 * dv1) / det, b = (dy1 * dv2 - dy2 * dv1) / det;
    const c = (dx2 * du1 - dx1 * du2) / det, d = (dy2 * du1 - dy1 * du2) / det;
    const e = p0[0] - a * p0[3] * 16 - c * p0[4] * 16;
    const ff = p0[1] - b * p0[3] * 16 - d * p0[4] * 16;
    const img = spriteCanvas(ctx, f.sprite);
    if (!img) return;
    ctx.save();
    ctx.globalAlpha = f.alpha * (1 - f.fog * 0.75) * (0.55 + this.day * 0.45);
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(a, b, c, d, e, ff);
    ctx.drawImage(img, 0, 0, 16, 16);
    ctx.restore();
  }
  fillTexture(ctx, f) {
    // Affine map pattern-space (tile px) -> screen from three
    // vertices' UVs; the shared edge of two faces maps identically
    // from both sides, so texture stays continuous across facets.
    const pts = f.pts;
    let best = null, bestDet = 0;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        for (let k = j + 1; k < pts.length; k++) {
          const [p0, p1, p2] = [pts[i], pts[j], pts[k]];
          const du1 = (p1[3] - p0[3]) * TEX, dv1 = (p1[4] - p0[4]) * TEX;
          const du2 = (p2[3] - p0[3]) * TEX, dv2 = (p2[4] - p0[4]) * TEX;
          const det = du1 * dv2 - du2 * dv1;
          if (Math.abs(det) > Math.abs(bestDet)) { bestDet = det; best = [p0, p1, p2, du1, dv1, du2, dv2]; }
        }
      }
    }
    if (!best || Math.abs(bestDet) < 1e-6) return;
    const [p0, p1, p2, du1, dv1, du2, dv2] = best;
    const dx1 = p1[0] - p0[0], dy1 = p1[1] - p0[1];
    const dx2 = p2[0] - p0[0], dy2 = p2[1] - p0[1];
    const a = (dx1 * dv2 - dx2 * dv1) / bestDet;
    const b = (dy1 * dv2 - dy2 * dv1) / bestDet;
    const c = (dx2 * du1 - dx1 * du2) / bestDet;
    const d = (dy2 * du1 - dy1 * du2) / bestDet;
    const tilePx = Math.sqrt(Math.abs(a * d - b * c)) * TEX;
    if (tilePx < 15 || tilePx > 1500) return; // moire / smear guard
    const e = p0[0] - a * p0[3] * TEX - c * p0[4] * TEX;
    const ff = p0[1] - b * p0[3] * TEX - d * p0[4] * TEX;
    const pat = texturePattern(ctx, f.tex);
    if (!pat) return;
    ctx.globalAlpha = f.alpha * (TEX_ALPHA[f.tex] || 0.9)
      * (1 - f.fog * 0.78) * (0.58 + this.day * 0.42);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (pat.setTransform) {
      try {
        pat.setTransform({ a, b, c, d, e, f: ff });
        ctx.fillStyle = pat;
        ctx.fill();
        return;
      } catch (err) { /* fall through to clip+transform */ }
    }
    ctx.save();
    ctx.clip();
    ctx.setTransform(a, b, c, d, e, ff);
    ctx.fillStyle = pat;
    const inv = 1 / (a * d - b * c);
    const corners = [[-60, -60], [VIEW_W + 60, -60], [VIEW_W + 60, VIEW_H + 60], [-60, VIEW_H + 60]]
      .map(([sx, sy]) => [((sx - e) * d - (sy - ff) * c) * inv, ((sy - ff) * a - (sx - e) * b) * inv]);
    const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
    ctx.fillRect(Math.min(...xs), Math.min(...ys),
      Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    ctx.restore();
  }
}

function buildTerrain(scene, state) {
  const p = state.player;
  const yaw = scene.proj.pose.yaw;
  const fx = Math.cos(yaw), fy = Math.sin(yaw);
  // Two LOD rings: fine jittered mesh near the surveyor, a coarse
  // ring out to 1950 so the vista ends in fog, not a terrain edge.
  // Shared jittered vertices: no regular grid, no cracks. Water
  // vertices ride a travelling wave into irregular facets.
  const ring = (step, rIn, rOut) => {
    const i0 = Math.floor((p.x - rOut) / step), i1 = Math.ceil((p.x + rOut) / step);
    const j0 = Math.floor((p.y - rOut) / step), j1 = Math.ceil((p.y + rOut) / step);
    const vertex = (i, j) => {
      const x = i * step + (hash2(i, j, 91) - 0.5) * step * 0.56;
      const y = j * step + (hash2(j, i, 97) - 0.5) * step * 0.56;
      const biome = paintBiomeAt(x, y);
      const water = biome === 'ocean' || biome === 'lake' || biome === 'river';
      if (water) {
        // Gerstner surface (waves.js): ocean rides the full field,
        // damped in the shallows so crests do not climb the beach;
        // lake and river only stir at a quarter strength.
        const shore = biome === 'ocean'
          ? Math.max(0.18, Math.min(1, (coastX(y) - x) / 320)) : 0.25;
        const scale = waveScale(state.weather.storm) * shore;
        const [dx, dy, h] = waveDisplacement(x, y, state.time, scale);
        // Mesh is coarser than the field: show ~60% of it so facets
        // read as swell, not ice plates (boat/buoys ride full height).
        return [x + dx * 0.45, y + dy * 0.45, -7 + h * 0.5];
      }
      return [x, y, heightAt(x, y)];
    };
    for (let i = i0; i < i1; i++) {
      for (let j = j0; j < j1; j++) {
        const mx = (i + 0.5) * step, my = (j + 0.5) * step;
        const dx = mx - p.x, dy = my - p.y;
        const d = Math.hypot(dx, dy);
        if (d > rOut || d < rIn) continue;
        if (d > 320 && (dx * fx + dy * fy) / (d || 1) < -0.34) continue;
        const a = vertex(i, j), b = vertex(i + 1, j);
        const c = vertex(i + 1, j + 1), e = vertex(i, j + 1);
        const tris = (i + j) % 2 === 0 ? [[a, b, c], [a, c, e]] : [[a, b, e], [b, c, e]];
        for (let k = 0; k < 2; k++) {
          const t = tris[k];
          const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
          const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
          const biome = paintBiomeAt(cx, cy);
          const water = biome === 'ocean' || biome === 'lake' || biome === 'river';
          const tex = water ? 'water'
            : { grass: 'grass', meadow: 'meadow', forest: 'needle', desert: 'sand',
              snow: 'snow', beach: 'salt', shore: 'salt' }[biome] || 'grass';
          if (water) {
            // Depth gradient + transparency (zhi: 透明渐变反光):
            // pale turquoise shallows over a visible sand bed,
            // deepening to dark blue offshore / mid-lake, sun
            // glitter riding the flowing water texture.
            const depth01 = biome === 'ocean'
              ? clamp((coastX(cy) - cx) / 560, 0, 1)
              : biome === 'lake'
                ? clamp((1 - Math.min(...LAKES.map((l) => lakeFactor(cx, cy, l)))) / 0.5, 0, 1)
                : clamp((40 - riverDistance(cx, cy)) / 40, 0, 1);
            const ramp = ['#57C2C8', '#35A8BC', '#1E86A0', '#146B84', '#0F4E6E'];
            const color = ramp[Math.min(4, Math.floor(depth01 * 5))];
            if (depth01 < 0.55) {
              const bed = t.map(([x, y]) => [x, y, -14]);
              scene.tri(bed[0], bed[1], bed[2], '#DCC794', 1,
                { bias: 740, noStroke: true, tex: 'salt' });
            }
            scene.tri(t[0], t[1], t[2], color, 0.86 + depth01 * 0.11,
              { bias: 700, noStroke: true, tex, spec: true });
          } else {
            const color = biomeColor(biome, Math.floor(cx / 170) + k * 3, Math.floor(cy / 170) + k);
            scene.tri(t[0], t[1], t[2], color, 1,
              { bias: 700, noStroke: true, tex });
          }
        }
      }
    }
  };
  ring(52, 0, 880);
  ring(138, 800, 1950);
}

// Natural-ground towns (zhi: 沙丘草甸松林去掉砖石地面): the ger
// camp stands on meadow grass, the mukeleng lane on needle litter,
// the ayiwang bazaar on packed sand — no slab apron, no house pads,
// no stone curbs. Lanes and the market ground are worn earth only.
// Brinehaven and Frostcamp keep their flat paving.
const NATURAL_GROUND = {
  saltmere: { plazaTex: 'dirt', plaza: '#C2A878', lane: ['#A98F5F', '#C7AB72'] },
  pinehollow: { plazaTex: 'needle', plaza: '#6E5638', lane: ['#5F4630', '#7D5E3D'] },
  dunecamp: { plazaTex: 'sand', plaza: '#E8C98F', lane: ['#D9B878', '#EBCB96'] },
};

function townAt(x, y) {
  for (const t of TOWNS) {
    if (t.id === 'brinehaven') {
      if (Math.hypot((x - t.x - 60) / 520, (y - t.y) / 720) < 1.02) return t;
    } else if (dist(x, y, t.x, t.y) < 455) return t;
  }
  return null;
}
function ribbon(scene, line, width, color, lift, state, maxDist = 2100, tex = null, opts = {}) {
  const p = state.player;
  let arc = 0; // arclength along the line, for downstream flow UVs
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1];
    const len = dist(ax, ay, bx, by);
    const steps = Math.max(1, Math.ceil(len / 44));
    const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps;
      const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0;
      const x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1;
      if (dist(p.x, p.y, (x0 + x1) / 2, (y0 + y1) / 2) > maxDist) continue;
      const w = width / 2;
      // Inside a town the street is paved slabs on the flat town
      // datum: one constant height, world-UV paving, no dirt, no
      // slope, no stretched or missing texture (zhi).
      let town = opts.paveTowns ? townAt((x0 + x1) / 2, (y0 + y1) / 2) : null;
      if (town) { const b = biomeAt((x0 + x1) / 2, (y0 + y1) / 2);
        if (b === 'ocean' || b === 'lake' || b === 'river') town = null; }
      // Natural-ground towns: the road stays a flat dirt track
      // through town instead of turning into slabs.
      const paved = town && !NATURAL_GROUND[town.id] ? town : null;
      const flatZ = town ? 6.1 : opts.flatZ;
      const H = flatZ != null ? () => flatZ
        : (x, y) => Math.max(heightAt(x, y), -2) + lift;
      const segTex = paved ? 'paving' : tex;
      // Downstream flow (zhi: 水流流动感): u runs along the line
      // and slides backwards with time, so the printed waves and
      // foam physically travel downstream along the river instead
      // of drifting diagonally across it. Centre runs fastest.
      let flowUvs = null;
      if (opts.flow && segTex) {
        const sc = TEX_SCALE[segTex] || 100;
        const u0 = (arc + len * t0 - state.time * opts.flow) / sc;
        const u1 = (arc + len * t1 - state.time * opts.flow) / sc;
        flowUvs = [[u0, -w / sc], [u0, w / sc], [u1, w / sc], [u1, -w / sc]];
      }
      scene.quad(
        [x0 + nx * w, y0 + ny * w, H(x0 + nx * w, y0 + ny * w)],
        [x0 - nx * w, y0 - ny * w, H(x0 - nx * w, y0 - ny * w)],
        [x1 - nx * w, y1 - ny * w, H(x1 - nx * w, y1 - ny * w)],
        [x1 + nx * w, y1 + ny * w, H(x1 + nx * w, y1 + ny * w)],
        paved ? paved.plaza[opts.paveShade || 0]
          : town ? NATURAL_GROUND[town.id].lane[opts.paveShade ? 0 : 1]
          : color, opts.alpha ?? 1,
        { bias: opts.bias ?? 560, noStroke: true, tex: segTex,
          texAlways: segTex === 'paving', spec: segTex === 'water',
          uvs: flowUvs, noDrift: !!flowUvs });
    }
    arc += len;
  }
}

// Flat paved town ground: a subdivided slab apron over the whole
// built area (clipped to land), house courtyard pads, and a grid
// plaza with a curb ring — all at constant heights on the town
// datum, world-UV paving so slabs never stretch or go missing.
function pavedGrid(scene, cx, cy, rx, ry, z, color, bias, clip, tex = 'paving', alpha = 1) {
  const step = 46;
  for (let gx = Math.floor((cx - rx) / step); gx * step < cx + rx; gx++) {
    for (let gy = Math.floor((cy - ry) / step); gy * step < cy + ry; gy++) {
      const x0 = gx * step, y0 = gy * step;
      const mx = x0 + step / 2, my = y0 + step / 2;
      if (Math.hypot((mx - cx) / rx, (my - cy) / ry) > 1) continue;
      if (clip && !clip(mx, my)) continue;
      scene.quad([x0, y0, z], [x0 + step, y0, z],
        [x0 + step, y0 + step, z], [x0, y0 + step, z], color, alpha,
        { bias, noStroke: true, tex, texAlways: tex === 'paving' });
    }
  }
}
function curbRing(scene, cx, cy, rx, ry, z, color, state) {
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    const b = biomeAt(mx, my);
    if (b === 'ocean' || b === 'lake' || b === 'river') continue; // curb stops at water
    ribbon(scene, [pts[i], pts[i + 1]], 15, color, 0, state, 2400, 'paving',
      { flatZ: z, bias: 534 });
  }
}
function buildTownPaving(scene, state, town) {
  const land = (x, y) => {
    const b = biomeAt(x, y);
    return b !== 'ocean' && b !== 'lake' && b !== 'river';
  };
  const natural = NATURAL_GROUND[town.id];
  if (natural) {
    // No brick or stone ground (zhi): houses stand straight on
    // the biome terrain (meadow / needle litter / sand, already
    // flattened to the town datum); only the market ground is a
    // worn-earth patch round the well, no curbs, no pads.
    const r = { saltmere: 152, pinehollow: 142, dunecamp: 162 }[town.id];
    pavedGrid(scene, town.x, town.y, r, r * 0.82, 5.6, natural.plaza, 552,
      land, natural.plazaTex, 0.82); // worn earth melts into the biome
    return;
  }
  if (town.id === 'brinehaven') {
    // Fishing village: paved strip along the shore, clipped to land
    // east of the coastline so no slab ever floats on the sea.
    pavedGrid(scene, town.x + 110, town.y, 400, 720, 5.4, town.plaza[1], 558,
      (x, y) => land(x, y) && x > coastX(y) + 44);
  } else {
    pavedGrid(scene, town.x, town.y, 445, 415, 5.4, town.plaza[1], 558, land);
    curbRing(scene, town.x, town.y, 445, 415, 5.55, '#8A7A5C', state);
  }
  // Courtyard pad under every house, aligned to its plan yaw.
  for (const house of state.world.houses) {
    if (house.style !== town.id) continue;
    const yaw = house.yaw ?? 0, c = Math.cos(yaw), sn = Math.sin(yaw);
    const hw = house.w / 2 + 24, hd = house.h / 2 + 24;
    const P = (lx, ly) => [house.x + lx * c - ly * sn, house.y + lx * sn + ly * c, 5.7];
    const nx = Math.max(2, Math.round(hw * 2 / 46)), ny = Math.max(2, Math.round(hd * 2 / 46));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const lx0 = -hw + (i / nx) * hw * 2, lx1 = -hw + ((i + 1) / nx) * hw * 2;
      const ly0 = -hd + (j / ny) * hd * 2, ly1 = -hd + ((j + 1) / ny) * hd * 2;
      const mx = house.x + ((lx0 + lx1) / 2) * c - ((ly0 + ly1) / 2) * sn;
      const my = house.y + ((lx0 + lx1) / 2) * sn + ((ly0 + ly1) / 2) * c;
      if (!land(mx, my)) continue;
      scene.quad(P(lx0, ly0), P(lx1, ly0), P(lx1, ly1), P(lx0, ly1),
        town.plaza[0], 1, { bias: 552, noStroke: true, tex: 'paving', texAlways: true });
    }
  }
  // Plaza: grid slabs (not a stretched fan) + curb + centre ring.
  const r = { brinehaven: 190, saltmere: 152, pinehollow: 142, frostcamp: 158, dunecamp: 162 }[town.id];
  pavedGrid(scene, town.x, town.y, r, r * 0.82, 6.3, town.plaza[0], 540, land);
  curbRing(scene, town.x, town.y, r, r * 0.82, 6.45, '#8A7A5C', state);
  curbRing(scene, town.x, town.y, 36, 30, 6.45, town.plazaRing, state);
}

function buildRoadsAndTowns(scene, state) {
  for (const road of ROADS) ribbon(scene, road, 62, '#C9A86A', 1.6, state, 2100, 'dirt', { paveTowns: true, paveShade: 1 });
  for (const road of ROADS) ribbon(scene, road, 40, '#DDBE82', 2.2, state, 2100, 'dirt', { paveTowns: true, paveShade: 0, bias: 548 });
  for (const river of RIVERS) {
    // Flow speeds in world units/s, slowest at the banks, fastest
    // mid-stream — the shear itself reads as current.
    ribbon(scene, river, 88, '#FFFFFF', 0, state, 2100, 'foam', { flatZ: -2.1, alpha: 0.30, bias: 575, flow: 62 });
    ribbon(scene, river, 74, '#2E8AA8', 0.4, state, 2100, 'water', { alpha: 0.92, flow: 98 });
    ribbon(scene, river, 34, '#EAFBFF', 0, state, 2100, 'foam', { flatZ: -1.15, alpha: 0.34, bias: 545, flow: 132 });
  }
  buildRiverFlow(scene, state);
  buildShoreFoam(scene, state);
  buildSeaWaves(scene, state);
  for (const b of state.world.bridges) {
    if (dist(state.player.x, state.player.y, b.x0, b.y0) > 1900) continue;
    const ang = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
    const len = dist(b.x0, b.y0, b.x1, b.y1) + 40;
    scene.box((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 3, len, 66, 7, '#8A6238', ang, '#A87C4A', 1, { bias: -60, tex: 'wood' });
    for (const side of [1, -1]) {
      const rx = (b.x0 + b.x1) / 2 - Math.sin(ang) * side * 30;
      const ry = (b.y0 + b.y1) / 2 + Math.cos(ang) * side * 30;
      scene.box(rx, ry, 18, len, 5, 5, '#6D4A2A', ang, null, 1, { bias: -60 });
      for (let t = -0.42; t <= 0.43; t += 0.21) {
        scene.box((b.x0 + b.x1) / 2 + Math.cos(ang) * len * t - Math.sin(ang) * side * 30,
          (b.y0 + b.y1) / 2 + Math.sin(ang) * len * t + Math.cos(ang) * side * 30,
          8, 5, 5, 14, '#6D4A2A', ang, null, 1, { bias: -60 });
      }
    }
  }
  for (const town of TOWNS) {
    if (dist(state.player.x, state.player.y, town.x, town.y) > 2200) continue;
    // Paved apron + house pads + grid plaza, then settlement lanes
    // as flat slab streets with curb edges (shore lane / ger ring /
    // forest side lanes / compound rows / ayiwang alley grid).
    buildTownPaving(scene, state, town);
    const natural = NATURAL_GROUND[town.id];
    for (const lane of TOWN_LANES[town.id]) {
      const line = lane.map(([dx, dy]) => [town.x + dx, town.y + dy]);
      const w = town.id === 'dunecamp' ? 30 : 40;
      if (natural) {
        // Worn-earth lanes: ger ring track, forest lane, sand alley.
        const tex = town.id === 'dunecamp' ? 'sand' : 'dirt';
        ribbon(scene, line, w + 12, natural.lane[0], 0, state, 2100, tex, { flatZ: 5.8, bias: 546 });
        ribbon(scene, line, w, natural.lane[1], 0, state, 2100, tex, { flatZ: 5.95, bias: 542 });
      } else {
        ribbon(scene, line, w + 12, '#8A7A5C', 0, state, 2100, 'paving', { flatZ: 5.95, bias: 546 });
        ribbon(scene, line, w, town.plaza[0], 0, state, 2100, 'paving', { flatZ: 6.15, bias: 542 });
      }
    }
  }
  scene.box(DOCK.x - 30, DOCK.y, 2, 190, 44, 8, '#8A6238', 0, '#A87C4A', 1, { bias: -60, tex: 'wood' });
}


// River current made visible (zhi: 水流流动感): elongated foam
// streaks in three lanes ride downstream along the polyline,
// faster mid-stream, fading in and out as they run; short ripple
// chevrons between them point downstream. Positions are pure
// functions of state.time, so browser and Node frames agree.
function buildRiverFlow(scene, state) {
  const p = state.player, t = state.time;
  for (let r = 0; r < RIVERS.length; r++) {
    const river = RIVERS[r];
    const segs = [];
    let total = 0;
    for (let i = 0; i < river.length - 1; i++) {
      const len = dist(river[i][0], river[i][1], river[i + 1][0], river[i + 1][1]);
      segs.push({ a: river[i], b: river[i + 1], len, s0: total });
      total += len;
    }
    const at = (s) => { // point + unit tangent at arclength s
      const seg = segs.find((g) => s <= g.s0 + g.len) || segs[segs.length - 1];
      const k = clamp((s - seg.s0) / (seg.len || 1), 0, 1);
      const tx = (seg.b[0] - seg.a[0]) / (seg.len || 1);
      const ty = (seg.b[1] - seg.a[1]) / (seg.len || 1);
      return [seg.a[0] + (seg.b[0] - seg.a[0]) * k,
        seg.a[1] + (seg.b[1] - seg.a[1]) * k, tx, ty];
    };
    const lanes = [
      { off: -21, speed: 74, w: 7.5, alpha: 0.62 },
      { off: 0, speed: 128, w: 10.5, alpha: 0.85 },
      { off: 21, speed: 74, w: 7.5, alpha: 0.62 },
      { off: -10, speed: 104, w: 6, alpha: 0.55 },
      { off: 11, speed: 104, w: 6, alpha: 0.55 },
    ];
    const spacing = 168;
    lanes.forEach((lane, li) => {
      const drift = (t * lane.speed) % spacing;
      const count = Math.ceil(total / spacing) + 1;
      for (let k = 0; k < count; k++) {
        const s = k * spacing + drift + li * 47;
        if (s > total - 30) continue;
        const jitter = (hash2(k * 3 + li * 17, r * 31 + li, 601) - 0.5) * 9;
        const dashLen = 52 + hash2(k + li * 7, r * 13 + li, 603) * 44;
        const [x, y, tx, ty] = at(s);
        if (dist(p.x, p.y, x, y) > 2000) continue;
        const nx = -ty, ny = tx;
        const cx = x + nx * (lane.off + jitter), cy = y + ny * (lane.off + jitter);
        const [ex, ey] = at(Math.min(total, s + dashLen));
        const eOff = lane.off + jitter;
        const fade = 0.55 + 0.45 * Math.sin(t * 2.1 + k * 1.7 + li * 2.3);
        // Tapered streak: wide head, narrow tail, foam texture
        // flowing along it so the dash itself streams.
        const hw = lane.w / 2;
        scene.quad(
          [cx + nx * hw, cy + ny * hw, -0.55],
          [cx - nx * hw, cy - ny * hw, -0.55],
          [ex + nx * eOff - nx * hw * 0.35, ey + ny * eOff - ny * hw * 0.35, -0.55],
          [ex + nx * eOff + nx * hw * 0.35, ey + ny * eOff + ny * hw * 0.35, -0.55],
          '#FFFFFF', lane.alpha * fade,
          { bias: 538, noStroke: true,
            uvs: [[s / 72 - t * lane.speed / 72, -0.1], [s / 72 - t * lane.speed / 72, 0.1],
              [(s + dashLen) / 72 - t * lane.speed / 72, 0.05],
              [(s + dashLen) / 72 - t * lane.speed / 72, -0.05]],
            noDrift: true });
      }
    });
    // Ripple chevrons: little V wakes opening upstream, apex
    // downstream, sliding with the mid-stream current.
    const cSpacing = 236, cDrift = (t * 112) % cSpacing;
    for (let k = 0; k < Math.ceil(total / cSpacing) + 1; k++) {
      const s = k * cSpacing + cDrift + 90;
      if (s > total - 40) continue;
      const [x, y, tx, ty] = at(s);
      if (dist(p.x, p.y, x, y) > 2000) continue;
      const nx = -ty, ny = tx;
      const off = (hash2(k * 5, r * 7, 607) - 0.5) * 26;
      const cx = x + nx * off, cy = y + ny * off;
      const fade = 0.5 + 0.5 * Math.sin(t * 1.8 + k * 2.1);
      for (const side of [1, -1]) {
        scene.quad(
          [cx, cy, -0.45],
          [cx + nx * side * 4, cy + ny * side * 4, -0.45],
          [cx - tx * 34 + nx * side * 20, cy - ty * 34 + ny * side * 20, -0.45],
          [cx - tx * 38 + nx * side * 16, cy - ty * 38 + ny * side * 16, -0.45],
          '#FFFFFF', 0.52 * fade, { bias: 536, noStroke: true });
      }
    }
  }
}

// Animated shore foam + travelling breakers (zhi: 海浪推岸):
// three crest lines are born offshore, run east toward the beach
// growing and brightening, then break into the shore lace, which
// surges up the sand and falls back. Lake shores keep a gentle
// breathing lace. All phases derive from state.time.
function buildShoreFoam(scene, state) {
  const p = state.player, t = state.time;
  const crestPeriod = 5.6; // seconds per wave set reaching shore
  for (let y = Math.max(0, p.y - 2100); y < Math.min(3400, p.y + 2100); y += 58) {
    // Shore lace: surges landward as each crest arrives, then
    // retreats — offset, width and alpha share the crest phase.
    const phase = ((t / crestPeriod + y * 0.00035) % 1 + 1) % 1;
    const surge = Math.pow(Math.max(0, Math.sin(phase * Math.PI * 2 - 0.6)), 1.6);
    const x = coastX(y) - 26 + surge * 34 + Math.sin(t * 1.35 + y * 0.016) * 5;
    if (dist(p.x, p.y, x, y) > 2200) continue;
    const xNext = coastX(y + 58) - 26
      + Math.pow(Math.max(0, Math.sin((((t / crestPeriod + (y + 58) * 0.00035) % 1)) * Math.PI * 2 - 0.6)), 1.6) * 34
      + Math.sin(t * 1.35 + (y + 58) * 0.016) * 5;
    ribbon(scene, [[x, y], [xNext, y + 58]],
      30 + surge * 26, '#FFFFFF', 0, state, 2400, 'foam',
      { flatZ: -5.5, alpha: 0.40 + surge * 0.34, bias: 522 });
    // Travelling crests: prog 0 = born 230 out, 1 = breaking.
    for (let c = 0; c < 3; c++) {
      const prog = (((t / crestPeriod + c / 3 + y * 0.00035) % 1) + 1) % 1;
      const off = -230 + prog * 218;
      const scallop = Math.sin(y * 0.021 - t * 2.2 + c * 1.9) * 9;
      const cx2 = coastX(y) + off + scallop;
      const progN = (((t / crestPeriod + c / 3 + (y + 58) * 0.00035) % 1) + 1) % 1;
      const cx2n = coastX(y + 58) - 230 + progN * 218
        + Math.sin((y + 58) * 0.021 - t * 2.2 + c * 1.9) * 9;
      // Fade in offshore, peak just before breaking, dissolve
      // into the shore lace; gaps along the crest keep it lacy.
      const gap = hash2(Math.floor(y / 174), c * 7 + Math.floor(t / crestPeriod), 611);
      const alpha = Math.sin(Math.min(1, prog * 1.12) * Math.PI) * 0.85
        * (gap > 0.82 ? 0.25 : 1);
      if (alpha < 0.03) continue;
      ribbon(scene, [[cx2, y], [cx2n, y + 58]],
        16 + prog * 22, '#FFFFFF', 0, state, 2400, 'foam',
        { flatZ: -5.45 + prog * 0.35, alpha, bias: 524 });
      // Solid wash under the lace so the crest reads at distance.
      ribbon(scene, [[cx2 - 6, y], [cx2n - 6, y + 58]],
        20 + prog * 26, '#DFF6FA', 0, state, 2400, null,
        { flatZ: -5.6 + prog * 0.35, alpha: alpha * 0.42, bias: 528 });
      // Bright crest lip on the leading (shoreward) edge.
      ribbon(scene, [[cx2 + 9 + prog * 8, y], [cx2n + 9 + progN * 8, y + 58]],
        6 + prog * 7, '#FFFFFF', 0, state, 2400, null,
        { flatZ: -5.3 + prog * 0.35, alpha: alpha * 0.75, bias: 520 });
    }
  }
  for (const isle of ISLANDS) {
    if (dist(p.x, p.y, isle.x, isle.y) > 2400) continue;
    const pts = [];
    for (let i = 0; i <= 52; i++) {
      const a = (i / 52) * Math.PI * 2;
      const k = 1.015 + Math.sin(t * 1.3 + a * 5 + isle.x) * 0.012;
      pts.push([isle.x + Math.cos(a) * isle.rx * k, isle.y + Math.sin(a) * isle.ry * k]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      ribbon(scene, [pts[i], pts[i + 1]], 26, '#FFFFFF', 0, state, 2400, 'foam',
        { flatZ: -5.5, alpha: 0.5, bias: 522 });
    }
  }
  for (const lake of LAKES) {
    if (dist(p.x, p.y, lake.x, lake.y) > 2400) continue;
    const pts = [];
    for (let i = 0; i <= 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      const k = 0.985 + Math.sin(t * 1.25 + a * 5) * 0.009;
      pts.push([lake.x + Math.cos(a) * lake.rx * k, lake.y + Math.sin(a) * lake.ry * k]);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      ribbon(scene, [pts[i], pts[i + 1]], 24, '#FFFFFF', 0, state, 2400, 'foam',
        { flatZ: -5.55, alpha: 0.46, bias: 522 });
    }
  }
}

// Upright 3D flower clusters (zhi: 草甸花立起来, no flat ground
// blobs): green stem + leaves + five tilted petal quads + centre,
// swaying in the wind. Used for meadow decor and cottage gardens.
const BLOOM = ['flower-pink', 'flower-yellow', 'flower-white', 'flower-purple', 'flower-red'];
function buildCrossSprite(scene, x, y, w, h, sprite, seed, sway) {
  const z = heightAt(x, y);
  for (const rot of [0.78, 0.78 + Math.PI / 2]) { // X from above
    const dx = Math.cos(rot + seed) * w / 2, dy = Math.sin(rot + seed) * w / 2;
    scene.quad(
      [x - dx, y - dy, z - 1], [x + dx, y + dy, z - 1],
      [x + dx + sway, y + dy, z + h], [x - dx + sway, y - dy, z + h],
      '#FFFFFF', 0.99,
      { sprite, noStroke: true, uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
  }
}
function buildFlowerCluster(scene, x, y, seed, time, n = 5, tall = 1) {
  for (let i = 0; i < n; i++) {
    const a = hash2(x + i * 13, y - i * 7, 71) * 6.28;
    const rr = i === 0 ? 0 : 6 + hash2(x - i * 3, y + i * 11, 73) * 11;
    const fx = x + Math.cos(a) * rr, fy = y + Math.sin(a) * rr;
    const sway = Math.sin(time * 1.6 + seed * 9 + i * 1.7) * 1.8;
    const kind = BLOOM[Math.floor(hash2(fx, fy, 83) * BLOOM.length) % BLOOM.length];
    buildCrossSprite(scene, fx, fy, 19, (23 + hash2(fx, fy, 79) * 7) * tall, kind, seed + i, sway);
  }
  // Grass tufts fill the gaps between the flowers.
  for (let i = 0; i < 3; i++) {
    const a = hash2(x - i * 17, y + i * 5, 89) * 6.28;
    const sway = Math.sin(time * 1.9 + seed * 7 + i * 2.3) * 1.5;
    buildCrossSprite(scene, x + Math.cos(a) * 13, y + Math.sin(a) * 13,
      22, 16, 'grass-tuft', seed + i * 0.7, sway);
  }
}
function buildGrassTuft(scene, x, y, seed, time) {
  for (let i = 0; i < 3; i++) {
    const a = hash2(x + i * 9, y - i * 13, 97) * 6.28;
    const sway = Math.sin(time * 1.9 + seed * 7 + i * 2.1) * 1.6;
    buildCrossSprite(scene, x + Math.cos(a) * 9, y + Math.sin(a) * 9,
      23, 17, seed > 0.85 ? 'grass-dry' : 'grass-tuft', seed + i, sway);
  }
}


// Pine-forest shrubs (zhi: 松林灌木丛): layered dark-green
// canopy blobs on twiggy stems, berry dots, fern cross-sprites.
function buildShrub(scene, x, y, seed, time) {
  const z = heightAt(x, y);
  const sway = Math.sin(time * 1.2 + seed * 8) * 0.8;
  for (let i = 0; i < 3; i++) {
    const a = seed * 6.28 + i * 2.1;
    scene.beam([x, y, z], [x + Math.cos(a) * 7 + sway, y + Math.sin(a) * 7, z + 13], 1.1, '#4A3626', 1);
  }
  scene.cluster(x + sway, y, z + 17, 15, '#1E4630', 1, seed);
  scene.cluster(x - 9 + sway, y + 5, z + 12, 10.5, '#26543A', 1, seed + 1.7);
  scene.cluster(x + 10 + sway, y - 4, z + 13, 11, '#2E6342', 1, seed + 3.1);
  for (let i = 0; i < 6; i++) { // red berries in the foliage
    const a = hash2(x + i * 7, y - i * 3, 103) * 6.28;
    scene.sphere(x + Math.cos(a) * 12 + sway, y + Math.sin(a) * 9,
      z + 15 + hash2(x - i, y + i, 107) * 9, 1.9, '#C0392B', 1, 1.9, 5);
  }
  buildCrossSprite(scene, x + 16, y + 8, 24, 15, 'grass-tuft', seed + 2, sway);
  buildCrossSprite(scene, x - 16, y - 6, 22, 14, 'grass-tuft', seed + 4, -sway);
}


// Brinehaven fishing harbour: a timber pier reaching west from the
// shore lane into real sea water (coastX(2660) ~ 786, pier tip at
// x=560), moored fishing boats west of the coastline, breakwater
// rocks and harbour lanterns. Houses stay inland; only the pier
// and boats touch the water.
function buildHarbour(scene, state) {
  const py = 2660, hx = MAINLAND_DX;
  scene.box(740 + hx, py, 4, 360, 46, 9, '#8A6238', 0, '#A87C4A', 1, { bias: -60, tex: 'wood' });
  for (let x = 580 + hx; x <= 880 + hx; x += 42) for (const sy of [-19, 19]) {
    scene.cylinder(x, py + sy, -8, 3.2, 3.2, 26, '#5A3E22', 6, true, 1, 'wood');
  }
  for (const sy of [-21, 21]) scene.box(740 + hx, py + sy, 15, 360, 4, 4, '#6D4A2A', 0, null, 1, { tex: 'wood' });
  // Moored fishing boats: lofted hull, mast, furled sail, crates.
  const boats = [[605 + hx, 2592, 0.25, '#1F7A8C'], [640 + hx, 2732, -0.18, '#C9452C'], [560 + hx, 2668, 0.12, '#33597E']];
  for (const [bx, by, yaw, col] of boats) {
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    const P = (lx, ly, lz) => [bx + lx * c - ly * sn, by + lx * sn + ly * c, lz];
    scene.quad(P(-46, -13, 2), P(30, -15, 2), P(52, 0, 7), P(30, 15, 2), col, 1, { tex: 'wood' });
    scene.quad(P(-46, 13, 2), P(52, 0, 7), P(30, 15, 2), P(-46, -13, 2), col, 1, { tex: 'wood' });
    scene.box(bx, by, 8, 76, 25, 7, '#A87C4A', yaw, '#C9A86A', 1, { tex: 'wood' });
    scene.beam(P(2, 0, 12), P(2, 0, 74), 2.4, '#5A3E22', 1);
    scene.beam(P(2, 0, 70), P(-34, 0, 16), 1.2, '#8A6238', 1);
    scene.quad(P(3, 0, 68), P(-30, 0, 20), P(-26, 0, 15), P(3, 0, 30), '#F2EAD8', 0.96);
    const q = P(-24, 0, 0);
    scene.box(q[0], q[1], 13, 17, 17, 14, '#96754E', yaw, null, 1, { tex: 'wood' });
  }
  // Breakwater rocks arcing round the harbour mouth.
  for (let i = 0; i < 9; i++) {
    const a = -0.9 + i * 0.22;
    const rx = 535 + hx + Math.cos(a) * 55, ry = py + Math.sin(a) * 150;
    scene.cone(rx, ry, -8, 19 + (i % 3) * 5, 24 + (i % 3) * 4, '#7E858C', 7, i * 0.7, 1, 'stone', 90);
  }
  for (const lx of [590 + hx, 740 + hx, 900 + hx]) {
    scene.cylinder(lx, py - 17, 10, 1.8, 1.5, 42, '#3A3428', 5, true, 1);
    scene.sphere(lx, py - 17, 56, 5.3, scene.day < 0.55 ? '#FFD98A' : '#E8DCC2', 1);
    if (scene.day < 0.62) scene.glowDisc(lx, py - 17, 12, 42, '#FFC978', 0.13);
  }
}

// Prescribed sea lane buoys (zhi: 规定航线): red-white channel marks
// every ~260 along SEA_ROUTE, bobbing, lantern-lit at dusk — the
// lane you must sail, visible from the helm.
function buildSeaRouteBuoys(scene, state) {
  for (let i = 0; i < SEA_ROUTE.length - 1; i++) {
    const [ax, ay] = SEA_ROUTE[i], [bx, by] = SEA_ROUTE[i + 1];
    const len = Math.hypot(bx - ax, by - ay), steps = Math.max(1, Math.round(len / 260));
    for (let s = 0; s <= steps; s++) {
      if (i > 0 && s === 0) continue;
      const cx0 = ax + (bx - ax) * s / steps, cy0 = ay + (by - ay) * s / steps;
      const px = -(by - ay) / len, py = (bx - ax) / len;
      for (const side of [-72, 72]) { // paired channel marks: sail between them
        const x = cx0 + px * side, y = cy0 + py * side;
        if (dist(scene.proj.pose.cx, scene.proj.pose.cy, x, y) > 2400) continue;
        const bob = waveHeightAt(x, y, state.time, waveScale(state.weather.storm)) * 0.9;
        scene.cone(x, y, -8 + bob, 20, 44, side < 0 ? '#C9452C' : '#1F7A8C', 8, x * 0.01, 1, 'wood', 60);
        scene.cylinder(x, y, 24 + bob, 2.6, 2.6, 34, '#3A3428', 5, true, 1);
        scene.sphere(x, y, 64 + bob, 7, scene.day < 0.6 ? '#FFD98A' : '#FFF3D6', 1);
        if (scene.day < 0.66) scene.glowDisc(x, y, 10, 58, '#FFC978', 0.14);
      }
    }
  }
}

// Open-sea waves (zhi: 海面加波浪): travelling whitecap arcs over
// the whole ocean, not just the shore breakers — jittered crest
// dashes that drift east, brighten and fade on a swell phase, and
// steepen (taller, whiter, denser) inside an ocean storm.
function buildSeaWaves(scene, state) {
  const p = state.player, t = state.time;
  const storm = state.weather.storm === 'sea';
  const spacing = storm ? 150 : 185;
  const x0 = Math.floor((p.x - 1900) / spacing), x1 = Math.ceil((p.x + 1900) / spacing);
  const y0 = Math.floor((p.y - 1900) / spacing), y1 = Math.ceil((p.y + 1900) / spacing);
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
    const h1 = hash2(i, j, 701), h2 = hash2(j, i, 703);
    if (h1 < (storm ? 0.08 : 0.3)) continue; // gaps keep it lacy
    const drift = ((t * (storm ? 46 : 26) + h2 * spacing) % spacing);
    const x = i * spacing + h1 * 70 + drift - spacing / 2;
    const y = j * spacing + h2 * 80 + Math.sin(t * 0.9 + i * 1.3 + j) * 9;
    if (dist(p.x, p.y, x, y) > 1950) continue;
    if (biomeAt(x, y) !== 'ocean') continue;
    if (nearestIslandFactor(x, y) < 1.12) continue; // shore lace owns the rim
    const surfH = waveHeightAt(x, y, t, waveScale(state.weather.storm));
    const phase = Math.max(0, Math.min(1, 0.5 + surfH / (storm ? 22 : 11)));
    const len = (storm ? 74 : 58) + h2 * 46;
    const rise = (storm ? 13 : 8) * phase;
    const alpha = (storm ? 0.5 : 0.34) + phase * (storm ? 0.42 : 0.3);
    // Two-segment crest arc, bowed toward the wind, foam texture.
    const mx = x + len / 2, my = y - 13 - rise * 0.5;
    ribbon(scene, [[x, y], [mx, my]], 9 + phase * 7, '#FFFFFF', 0, state, 2100, 'foam',
      { flatZ: -6.4 + surfH + rise * 0.16, alpha, bias: 526 });
    ribbon(scene, [[mx, my], [x + len, y + 4]], 9 + phase * 7, '#FFFFFF', 0, state, 2100, 'foam',
      { flatZ: -6.4 + surfH + rise * 0.16, alpha: alpha * 0.85, bias: 526 });
    if (phase > 0.72) { // whitecap lip at the crest peak
      ribbon(scene, [[x + len * 0.3, y - 8], [x + len * 0.72, y - 10]], 5.5, '#FFFFFF', 0, state, 2100, null,
        { flatZ: -5.8 + surfH + rise * 0.2, alpha: alpha * 0.9, bias: 524 });
    }
  }
}

// Reefs in the prescribed lane (zhi: 礁石障碍): jagged rock teeth
// with foam collars, alternating sides of the centreline — weave
// between them or capsize (player.js).
function buildReefs(scene, state) {
  const t = state.time;
  for (const reef of REEFS) {
    if (dist(scene.proj.pose.cx, scene.proj.pose.cy, reef.x, reef.y) > 2400) continue;
    const foam = 0.55 + 0.3 * Math.sin(t * 2.2 + reef.x * 0.02);
    scene.glowDisc(reef.x, reef.y, -4, reef.r + 34, '#FFFFFF', 0.16 * foam + 0.1);
    const teeth = [[0, 0, 1], [-0.45, 0.3, 0.66], [0.42, 0.34, 0.58], [0.1, -0.48, 0.5], [-0.3, -0.36, 0.44]];
    teeth.forEach(([ox, oy, k], i) => {
      scene.cone(reef.x + ox * reef.r, reef.y + oy * reef.r, -10,
        reef.r * 0.52 * k + 8, (38 + (i % 3) * 12) * k + 12,
        i % 2 ? '#5E6B70' : '#47545A', 7, reef.x * 0.01 + i * 1.1, 1, 'stone', 80);
    });
    scene.sphere(reef.x, reef.y, 34, 6, '#EAF6F8', 0.75 * foam, 6, 5, null, true);
  }
}

// Land road obstacles (zhi: 陆地路上也加障碍): fallen pines,
// boulder falls, broken carts astride one side of the road —
// steer round them on foot or beast (blockers in world-gen).
function buildRoadObstacles(scene, state) {
  for (const o of ROAD_OBSTACLES) {
    if (dist(scene.proj.pose.cx, scene.proj.pose.cy, o.x, o.y) > 1900) continue;
    const z = heightAt(o.x, o.y);
    const c = Math.cos(o.yaw), sn = Math.sin(o.yaw);
    const P = (lx, ly, lz) => [o.x + lx * c - ly * sn, o.y + lx * sn + ly * c, z + lz];
    scene.shadow(o.x, o.y, z, 34, 0.2);
    if (o.kind === 'log') {
      // Fallen pine lying across half the road, branches up.
      const a = P(-6, -52, 9), b = P(10, 54, 13);
      scene.beam(a, b, 8.5, '#5A4030', 1);
      scene.beam(P(2, 8, 12), P(-26, 26, 42), 3.4, '#4A3626', 1);
      scene.beam(P(6, 30, 13), P(30, 44, 38), 3, '#4A3626', 1);
      scene.cluster(...P(-20, 30, 46), 17, '#1E4630', 1, o.x * 0.01);
      scene.cluster(...P(26, 46, 42), 14, '#26543A', 1, o.y * 0.01);
      scene.sphere(...P(-6, -54, 9), 9, '#C9A86A', 1, 9, 6);
    } else if (o.kind === 'rock') {
      scene.cone(o.x, o.y, z - 3, 30, 40, '#7E858C', 7, o.yaw, 1, 'stone', 80);
      scene.cone(o.x + 24, o.y + 14, z - 3, 19, 26, '#8D9499', 6, o.yaw + 1, 1, 'stone', 80);
      scene.cone(o.x - 22, o.y + 18, z - 3, 14, 19, '#6E767C', 6, o.yaw + 2, 1, 'stone', 80);
      scene.cone(o.x + 6, o.y - 24, z - 3, 11, 14, '#98A0A5', 6, o.yaw + 3, 1, 'stone', 80);
    } else { // broken cart, tipped bed and spilt crates
      scene.box(o.x, o.y, z + 16, 64, 36, 10, '#8A6238', o.yaw + 0.35, '#A87C4A', 1, { tex: 'wood' });
      scene.box(...P(-16, -24, 8), 30, 6, 30, '#6D4A2A', o.yaw + 0.35, null, 1, { tex: 'wood' });
      scene.box(...P(20, 22, 6), 26, 6, 26, '#6D4A2A', o.yaw + 1.2, null, 1, { tex: 'wood' });
      scene.box(...P(38, -18, 10), 24, 24, 20, '#96754E', o.yaw + 0.7, '#B08D5E', 1, { tex: 'wood' });
      scene.box(...P(-34, 20, 8), 20, 20, 16, '#A87C4A', o.yaw - 0.4, null, 1, { tex: 'wood' });
      scene.beam(P(-28, 0, 14), P(-62, -16, 4), 3.2, '#5A3E22', 1);
      scene.beam(P(-28, 0, 14), P(-60, 18, 4), 3.2, '#5A3E22', 1);
    }
  }
}

// Salt pans + entity salt piles on the salt coast (zhi: 实体小盐堆
// 锥体白盐堆盐田格): leveed grid plots of brine / white crust
// south-west of Brinehaven, cone piles drying on the levees.
function buildSaltPans(scene, state) {
  const brine = ['#6FB7B0', '#57A8B8', '#FFFFFF', '#8FC8BE', '#4E9CA8', '#F7F3E6'];
  let idx = 0;
  for (let row = 0; row < 4; row++) for (let col = 0; col < 2; col++, idx++) {
    const cx = 980 + MAINLAND_DX + col * 112, cy = 2920 + row * 88;
    const w = 96, d = 78, z = heightAt(cx, cy) + 5.5;
    // Levee frame.
    scene.box(cx, cy - d / 2, z - 2, w + 10, 9, 8, '#A98A5E', 0, null, 1, { tex: 'dirt' });
    scene.box(cx, cy + d / 2, z - 2, w + 10, 9, 8, '#A98A5E', 0, null, 1, { tex: 'dirt' });
    scene.box(cx - w / 2, cy, z - 2, 9, d + 10, 8, '#9A7C52', 0, null, 1, { tex: 'dirt' });
    scene.box(cx + w / 2, cy, z - 2, 9, d + 10, 8, '#9A7C52', 0, null, 1, { tex: 'dirt' });
    // Brine / crust surface inside the grid cell.
    scene.quad([cx - w / 2, cy - d / 2, z + 3.4], [cx + w / 2, cy - d / 2, z + 3.4],
      [cx + w / 2, cy + d / 2, z + 3.4], [cx - w / 2, cy + d / 2, z + 3.4],
      brine[idx % brine.length], 0.97, { tex: idx % 3 === 2 ? 'salt' : 'water', noStroke: true });
    // White salt pile cones drying on the levee corners.
    scene.cone(cx - w / 2, cy + d / 2, z + 5, 17, 24, '#FFFFFF', 9, idx, 1, 'salt');
    scene.cone(cx + w / 2, cy - d / 2, z + 5, 13, 18, '#F7F3E6', 8, idx + 2, 1, 'salt');
    if (idx % 2 === 0) scene.cone(cx, cy, z + 3.4, 15, 20, '#FFFFFF', 9, idx + 4, 1, 'salt');
    // Rake resting on the levee.
    scene.beam([cx - 20, cy + d / 2, z + 7], [cx + 16, cy + d / 2 + 4, z + 9], 1.6, '#6D4A2A', 1);
    scene.box(cx + 19, cy + d / 2 + 4, z + 5, 4, 16, 7, '#8A6238', 0.2, null, 1, { tex: 'wood' });
  }
  // Extra drying piles along the shore path to the pans.
  for (let i = 0; i < 5; i++) {
    scene.cone(1165 + MAINLAND_DX + (i % 2) * 30, 2860 + i * 68, 3, 14 + (i % 3) * 3, 19 + (i % 3) * 4,
      '#FFFFFF', 9, i * 1.3, 1, 'salt');
  }
}

// Houses (zhi: at least 3x person height, Chinese vernacular base).
// Person = 1.26 m, so every roofline clears 3.78 m: Jiaodong
// sea-grass stone house, Mongolian ger, mukeleng log house,
// north-east courtyard compound, Xinjiang ayiwang earthen block.
const HOUSE_STYLE = {
  brinehaven: { roofM: 4.9, wallFrac: 0.48 },
  saltmere:   { roofM: 3.95, wallFrac: 0.52 },
  pinehollow: { roofM: 5.0, wallFrac: 0.46 },
  frostcamp:  { roofM: 4.6, wallFrac: 0.62 },
  dunecamp:   { roofM: 4.1, wallFrac: 0.78 },
  fairyisle:  { roofM: 4.9, wallFrac: 0.48 },
};
function buildHouse(scene, house) {
  if (dist(scene.proj.pose.cx, scene.proj.pose.cy, house.x, house.y) < 52) return;
  const z = heightAt(house.x, house.y);
  // Front (+ly face with door) comes from the settlement plan.
  const yaw = house.yaw ?? 0;
  const st = HOUSE_STYLE[house.style] || HOUSE_STYLE.saltmere;
  const w = house.w, d = house.h;
  const rh = (st.roofM + (house.seed - 0.5) * 0.3) * M; // >=3.1x person
  const h = rh * st.wallFrac;                              // wall top
  let alpha = occluderAlpha(scene, house.x, house.y, 170, 0.035);
  if (dist(scene.proj.pose.cx, scene.proj.pose.cy, house.x, house.y) < 165) alpha = Math.min(alpha, 0.08);
  if (alpha > 0.5) scene.shadow(house.x, house.y, z, Math.max(w, d) * 0.62, 0.16);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, ly, lz) => [house.x + lx * c - ly * s, house.y + lx * s + ly * c, z + lz];
  const boxAt = (lx, ly, lz, bw, bd, bh, col, tex, topCol) => {
    const q = P(lx, ly, 0);
    scene.box(q[0], q[1], z + lz, bw, bd, bh, col, yaw, topCol || null, alpha, tex ? { tex } : undefined);
  };
  const night = 1 - scene.day > 0.25;
  const winCol = night ? '#FFC978' : '#2E4A56';
  const winAt = (lx, faceY, lz, ww, wh) => {
    scene.quad(P(lx - ww / 2 - 1.6, faceY, lz - 1.6), P(lx + ww / 2 + 1.6, faceY, lz - 1.6),
      P(lx + ww / 2 + 1.6, faceY, lz + wh + 1.6), P(lx - ww / 2 - 1.6, faceY, lz + wh + 1.6), '#4A3626', alpha);
    scene.quad(P(lx - ww / 2, faceY + 0.5, lz), P(lx + ww / 2, faceY + 0.5, lz),
      P(lx + ww / 2, faceY + 0.5, lz + wh), P(lx - ww / 2, faceY + 0.5, lz + wh), winCol, alpha * 0.95);
    scene.quad(P(lx - 0.8, faceY + 0.9, lz), P(lx + 0.8, faceY + 0.9, lz),
      P(lx + 0.8, faceY + 0.9, lz + wh), P(lx - 0.8, faceY + 0.9, lz + wh), '#4A3626', alpha);
  };
  const doorAt = (lx, faceY, dw, dh, col = '#5A3E22') => {
    scene.quad(P(lx - dw / 2 - 2, faceY, 0), P(lx + dw / 2 + 2, faceY, 0),
      P(lx + dw / 2 + 2, faceY, dh + 2), P(lx - dw / 2 - 2, faceY, dh + 2), '#3E2C1C', alpha);
    scene.quad(P(lx - dw / 2, faceY + 0.6, 0), P(lx + dw / 2, faceY + 0.6, 0),
      P(lx + dw / 2, faceY + 0.6, dh), P(lx - dw / 2, faceY + 0.6, dh), col, alpha, { tex: 'wood' });
    const knob = P(lx + dw / 2 - 3, faceY + 2, dh * 0.48);
    scene.sphere(knob[0], knob[1], knob[2], 1.8, '#D8A94E', alpha);
  };
  const face = d / 2 + 1.4;
  const win = (lx, lz, ww, wh) => winAt(lx, face, lz, ww, wh);
  const door = (lx, dw, dh, col) => doorAt(lx, face, dw, dh, col);
  // Pitched roof over a rectangular room centred at (cx, cy).
  const pitched = (cx, cy, ww, dd, wallTop, ridge, col, tex, gableCol) => {
    const hw = ww / 2 + 7, hd = dd / 2 + 7;
    for (let seg = 0; seg < 3; seg++) {
      const x0 = cx - hw + (seg / 3) * hw * 2, x1 = cx - hw + ((seg + 1) / 3) * hw * 2;
      const lip = seg % 2 ? 1.4 : 0;
      scene.quad(P(x0, cy - hd, wallTop + lip), P(x1, cy - hd, wallTop + lip),
        P(x1, cy, ridge + lip), P(x0, cy, ridge + lip), col, alpha, tex ? { tex } : undefined);
      scene.quad(P(x1, cy + hd, wallTop + lip), P(x0, cy + hd, wallTop + lip),
        P(x0, cy, ridge + lip), P(x1, cy, ridge + lip), col, alpha, tex ? { tex } : undefined);
    }
    scene.tri(P(cx - ww / 2, cy - dd / 2, wallTop), P(cx - ww / 2, cy, ridge - 2),
      P(cx - ww / 2, cy + dd / 2, wallTop), gableCol, alpha, { tex: 'stone' });
    scene.tri(P(cx + ww / 2, cy + dd / 2, wallTop), P(cx + ww / 2, cy, ridge - 2),
      P(cx + ww / 2, cy - dd / 2, wallTop), gableCol, alpha, { tex: 'stone' });
    scene.beam(P(cx - hw, cy, ridge + 1), P(cx + hw, cy, ridge + 1), 2.6, '#4A3626', alpha);
  };
  const chimneyAt = (lx, ly, baseZ, topZ, fat) => {
    const cp = P(lx, ly, 0);
    scene.box(cp[0], cp[1], z + baseZ, fat ? 15 : 10, fat ? 15 : 10, topZ - baseZ,
      fat ? '#7A8A96' : '#8A7E6B', yaw, null, alpha, { tex: 'stone' });
    scene.box(cp[0], cp[1], z + topZ, fat ? 18 : 13, fat ? 18 : 13, 4,
      house.style === 'frostcamp' ? '#FFFFFF' : '#6D5A48', yaw, null, alpha);
    if (alpha > 0.5) for (let i = 0; i < 3; i++) {
      const rise = ((scene.time * 11 + house.seed * 70 + i * 23) % 58);
      scene.sphere(cp[0] + rise * 0.24, cp[1] - rise * 0.10, z + topZ + 8 + rise,
        5 + rise * 0.17, '#E8EEF2', alpha * 0.34 * (1 - rise / 70), 5 + rise * 0.13, 6);
    }
  };

  if (house.style === 'fairyisle') {
    // Fairy Isle （仙岛） ancient xianxia architecture (zhi: 古建筑
    // 修仙风,飞檐楼阁塔): white walls, vermilion pillars, dark
    // teal tile roofs with upturned flying eaves, gold ridge
    // ornaments and red lanterns. The middle house is a two-storey
    // pavilion （楼阁） with double eaves and a balcony rail.
    const tile = '#234E52', tileHi = '#2E666B', pillar = '#B23A2E';
    const flyRoof = (ww, dd, wallTop, ridge) => {
      const hw = ww / 2 + 14, hd = dd / 2 + 13, seg = 6;
      for (let i = 0; i < seg; i++) {
        const x0 = -hw + (i / seg) * hw * 2, x1 = -hw + ((i + 1) / seg) * hw * 2;
        const lift = (x) => Math.pow(Math.abs(x) / hw, 3) * 17; // eaves sweep up at corners
        scene.quad(P(x0, hd, wallTop + lift(x0)), P(x1, hd, wallTop + lift(x1)),
          P(x1 * 0.92, 0, ridge), P(x0 * 0.92, 0, ridge), i % 2 ? tile : tileHi, alpha, { tex: 'roof' });
        scene.quad(P(x1, -hd, wallTop + lift(x1)), P(x0, -hd, wallTop + lift(x0)),
          P(x0 * 0.92, 0, ridge), P(x1 * 0.92, 0, ridge), i % 2 ? tileHi : tile, alpha, { tex: 'roof' });
      }
      for (const sx of [-1, 1]) {
        scene.tri(P(sx * ww / 2, -dd / 2, wallTop), P(sx * ww / 2, dd / 2, wallTop),
          P(sx * ww / 2 * 0.92, 0, ridge - 3), '#F2EAD8', alpha, { tex: 'plaster' });
        for (const sy of [-1, 1]) { // flying corner tips + gold finials
          scene.beam(P(sx * hw, sy * hd, wallTop + 16), P(sx * (hw + 9), sy * (hd + 7), wallTop + 30), 2.2, tile, alpha);
          const q = P(sx * (hw + 9), sy * (hd + 7), 0);
          scene.sphere(q[0], q[1], z + wallTop + 32, 3, '#D8A94E', alpha);
        }
        const q = P(sx * hw * 0.92, 0, 0); // ridge-end ornaments （鸱吻）
        scene.cone(q[0], q[1], z + ridge, 6, 17, '#D8A94E', 6, sx, alpha, 'roof');
      }
      scene.beam(P(-hw * 0.92, 0, ridge + 2), P(hw * 0.92, 0, ridge + 2), 3.4, '#1B3A3E', alpha);
    };
    const pillars = (ww, dd, base, top) => {
      for (const px of [-ww / 2, -ww / 6, ww / 6, ww / 2]) for (const py of [dd / 2 + 3, -dd / 2 - 3]) {
        const q = P(px, py, 0);
        scene.cylinder(q[0], q[1], z + base, 3.4, 3.4, top - base, pillar, 8, true, alpha, 'wood');
      }
      boxAt(0, dd / 2 + 3, top - 7, ww + 10, 5, 7, pillar, 'wood'); // architrave
      boxAt(0, -dd / 2 - 3, top - 7, ww + 10, 5, 7, pillar, 'wood');
    };
    const lanterns = (ww, dd, top) => {
      for (const px of [-ww / 2, ww / 2]) {
        const q = P(px, dd / 2 + 9, 0);
        scene.beam(P(px, dd / 2 + 9, top), P(px, dd / 2 + 9, top - 13), 0.8, '#3E2C1C', alpha);
        scene.sphere(q[0], q[1], z + top - 20, 6.5, '#D94F3D', alpha, 7.5, 8);
        scene.sphere(q[0], q[1], z + top - 20, 3, '#FFD98A', alpha * 0.9);
      }
    };
    boxAt(0, 0, 0, w + 22, d + 22, 8, '#8A7A66', 'stone'); // stone terrace
    const pavilion = house.y > 1000 && house.y < 1150;
    if (pavilion) {
      scene.box(house.x, house.y, z + 8, w, d, 52, '#F2EAD8', yaw, null, alpha, { tex: 'plaster' });
      pillars(w, d, 8, 60);
      door(0, 18, 40, '#7A2E22'); win(-w * 0.32, 30, 13, 20); win(w * 0.32, 30, 13, 20);
      flyRoof(w + 8, d + 8, 60, 92);
      lanterns(w, d, 60);
      // Upper storey set back on the lower roof, balcony rail round it.
      const uw = w * 0.62, ud = d * 0.66;
      const uq = P(0, 0, 0);
      scene.box(uq[0], uq[1], z + 84, uw, ud, 42, '#F7F1E2', yaw, null, alpha, { tex: 'plaster' });
      pillars(uw, ud, 84, 126);
      flyRoof(uw + 6, ud + 6, 126, 162);
      lanterns(uw, ud, 126);
      for (let i = 0; i <= 8; i++) {
        const px = -uw / 2 - 8 + i * (uw + 16) / 8;
        const q = P(px, ud / 2 + 10, 0);
        scene.cylinder(q[0], q[1], z + 84, 1.3, 1.3, 17, pillar, 6, true, alpha);
      }
      boxAt(0, ud / 2 + 10, 99, uw + 18, 3.5, 3.5, pillar, 'wood');
    } else {
      scene.box(house.x, house.y, z + 8, w, d, h, '#F2EAD8', yaw, null, alpha, { tex: 'plaster' });
      pillars(w, d, 8, 8 + h);
      door(0, 18, 40, '#7A2E22'); win(-w * 0.32, h * 0.52, 13, 20); win(w * 0.32, h * 0.52, 13, 20);
      flyRoof(w, d, 8 + h, rh + 22);
      lanterns(w, d, 8 + h);
      boxAt(0, d / 2 + 14, 0, 30, 12, 5, '#8A7A66', 'stone'); // steps
    }
    return;
  }

  if (house.style === 'saltmere') {
    // Mongolian ger: round felt wall (hana), orange uni roof poles
    // under the felt cone, toono crown ring, ropes over the roof,
    // painted door due south, stove pipe through the crown.
    const r = w / 2;
    scene.cylinder(house.x, house.y, z, r, r * 0.98, h, house.wall, 16, true, alpha, 'plaster');
    for (const zz of [h * 0.34, h - 5]) // tension bands round the felt
      scene.cylinder(house.x, house.y, z + zz, r + 0.9, r + 0.9, 4, '#C9452C', 16, false, alpha);
    for (let i = 0; i < 8; i++) { // felt seams
      const a = (i / 8) * Math.PI * 2 + 0.39;
      if (Math.abs(Math.sin(a) - 1) < 0.2) continue; // door side
      scene.beam([house.x + Math.cos(a) * (r + 0.6), house.y + Math.sin(a) * (r + 0.6), z + 3],
        [house.x + Math.cos(a) * (r + 0.6), house.y + Math.sin(a) * (r + 0.6), z + h - 3], 1.1, '#C9B490', alpha);
    }
    scene.cone(house.x, house.y, z + h - 2, r + 7, rh - h + 2, house.roof, 16, house.seed, alpha, 'plaster');
    for (let i = 0; i < 10; i++) { // uni poles showing through the felt
      const a = (i / 10) * Math.PI * 2;
      scene.beam([house.x + Math.cos(a) * (r + 6), house.y + Math.sin(a) * (r + 6), z + h],
        [house.x + Math.cos(a) * 10, house.y + Math.sin(a) * 10, z + rh - 3], 1.5, '#D96C2C', alpha);
    }
    scene.cylinder(house.x, house.y, z + rh - 7, 11, 11, 8, '#B3542E', 12, false, alpha);
    scene.beam([house.x - 10, house.y, z + rh], [house.x + 10, house.y, z + rh], 1.8, '#8A4A22', alpha);
    scene.beam([house.x, house.y - 10, z + rh], [house.x, house.y + 10, z + rh], 1.8, '#8A4A22', alpha);
    for (const a of [0.5, 2.6]) // horsehair ropes over the roof
      scene.beam([house.x + Math.cos(a) * (r + 7), house.y + Math.sin(a) * (r + 7), z + h - 4],
        [house.x - Math.cos(a) * (r + 7), house.y - Math.sin(a) * (r + 7), z + h - 4], 1.2, '#5A4632', alpha);
    doorAt(0, r - 1, 20, 38, '#D96C2C'); // painted south door
    for (let i = 0; i < 4; i++)
      scene.quad(P(-9 + i * 5, r + 0.4, 40), P(-6 + i * 5, r + 0.4, 40),
        P(-6 + i * 5, r + 0.4, 44), P(-9 + i * 5, r + 0.4, 44), i % 2 ? '#F2B33D' : '#1F7A8C', alpha);
    scene.cylinder(house.x, house.y, z + rh - 2, 3.4, 3.4, 20, '#4A4A52', 7, true, alpha);
    if (alpha > 0.5) for (let i = 0; i < 3; i++) {
      const rise = ((scene.time * 11 + house.seed * 70 + i * 23) % 58);
      scene.sphere(house.x + rise * 0.24, house.y - rise * 0.1, z + rh + 24 + rise,
        5 + rise * 0.17, '#E8EEF2', alpha * 0.34 * (1 - rise / 70), 5 + rise * 0.13, 6);
    }
    // Low pen fence arcing round the south side, gap at the door.
    let prev = null;
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (0.08 + (i / 8) * 0.84);
      const fx = Math.cos(a) * (r + 9), fy = Math.sin(a) * (r + 9);
      const q = P(fx, fy, 0);
      scene.box(q[0], q[1], z, 3.4, 3.4, 16, '#8A6238', yaw, null, alpha, { tex: 'wood' });
      if (prev && Math.abs(fx) > 14) {
        scene.beam(P(prev[0], prev[1], 13), P(fx, fy, 13), 1.6, '#8A6238', alpha);
        scene.beam(P(prev[0], prev[1], 7), P(fx, fy, 7), 1.4, '#8A6238', alpha);
      }
      prev = [fx, fy];
    }
    return;
  }

  if (house.style === 'dunecamp') {
    // Xinjiang ayiwang: thick earthen perimeter rooms with flat
    // roofs round an open inner courtyard; the raised central hall
    // carries the ayiwang skylight that lights and vents the house.
    const wallH = h;
    boxAt(0, -d / 2 + 11, 0, w, 22, wallH, house.wall, 'plaster', house.roof);
    boxAt(0, d / 2 - 11, 0, w, 22, wallH, house.wall, 'plaster', house.roof);
    boxAt(-w / 2 + 11, 0, 0, 22, d - 44, wallH, house.wall, 'plaster', house.roof);
    boxAt(w / 2 - 11, 0, 0, 22, d - 44, wallH, house.wall, 'plaster', house.roof);
    // Parapet rim round the flat roofs.
    boxAt(0, d / 2 - 2.5, wallH, w, 5, 11, house.wall, 'plaster');
    boxAt(0, -d / 2 + 2.5, wallH, w, 5, 11, house.wall, 'plaster');
    boxAt(w / 2 - 2.5, 0, wallH, 5, d, 11, house.wall, 'plaster');
    boxAt(-w / 2 + 2.5, 0, wallH, 5, d, 11, house.wall, 'plaster');
    // Courtyard floor and the central ayiwang hall + skylight.
    scene.quad(P(-w / 2 + 22, -d / 2 + 22, 2), P(w / 2 - 22, -d / 2 + 22, 2),
      P(w / 2 - 22, d / 2 - 22, 2), P(-w / 2 + 22, d / 2 - 22, 2), '#E8CCA0', alpha, { tex: 'dirt', noStroke: true });
    boxAt(0, 0, 0, w * 0.46, d * 0.46, rh * 0.84, '#F0DDB8', 'plaster', house.roof);
    boxAt(0, 0, rh * 0.84, w * 0.32, d * 0.32, rh * 0.16, '#8A6B48', 'wood', '#6D5236');
    for (const [lx, ly, ww] of [[0, d * 0.16 + 0.6, w * 0.26], [0, -d * 0.16 - 0.6, w * 0.26]])
      scene.quad(P(lx - ww / 2, ly, rh * 0.87), P(lx + ww / 2, ly, rh * 0.87),
        P(lx + ww / 2, ly, rh * 0.97), P(lx - ww / 2, ly, rh * 0.97), winCol, alpha * 0.95);
    // Arched gate in the thick front wall, plaster ornament, small
    // high exterior windows (heat stays out, light comes from above).
    door(0, 18, 40, '#1F7A8C');
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI, a1 = ((i + 1) / 6) * Math.PI;
      scene.tri(P(0, face + 0.6, 40), P(Math.cos(a0) * 9, face + 0.6, 40 + Math.sin(a0) * 9),
        P(Math.cos(a1) * 9, face + 0.6, 40 + Math.sin(a1) * 9), '#1F7A8C', alpha);
    }
    for (const ox of [-16, 16])
      scene.quad(P(ox - 3, face + 0.3, 18), P(ox + 3, face + 0.3, 18),
        P(ox + 3, face + 0.3, 52), P(ox - 3, face + 0.3, 52), '#F7F1E2', alpha * 0.9);
    win(-w * 0.32, wallH * 0.62, 9, 13); win(w * 0.32, wallH * 0.62, 9, 13);
    // Grape trellis shading a courtyard corner.
    const tx = -w / 2 + 30, ty = d / 2 - 30;
    for (const [px, py] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) {
      const q = P(tx + px, ty + py, 0);
      scene.cylinder(q[0], q[1], z, 1.8, 1.8, 34, '#6D4A2A', 5, true, alpha);
    }
    for (let i = -1; i <= 1; i++) {
      scene.beam(P(tx - 14, ty + i * 11, 36), P(tx + 14, ty + i * 11, 36), 1.5, '#6D4A2A', alpha);
      scene.beam(P(tx + i * 11, ty - 14, 37), P(tx + i * 11, ty + 14, 37), 1.5, '#6D4A2A', alpha);
    }
    const tq = P(tx, ty, 0);
    scene.cluster(tq[0], tq[1], z + 40, 17, '#4E7D3A', alpha, house.seed);
    for (let i = 0; i < 5; i++) {
      const q = P(tx - 10 + i * 5, ty + 12, 0);
      scene.sphere(q[0], q[1], z + 31, 2.6, '#6B4A8C', alpha, 3.4, 5);
    }
    for (const px of [-w * 0.42, w * 0.42]) { // clay jars by the gate
      const q = P(px, d / 2 + 10, 0);
      scene.cylinder(q[0], q[1], z, 6, 4.5, 12, '#B3542E', 7, true, alpha, 'plaster');
      scene.cluster(q[0], q[1], z + 16, 7, '#4E7D3A', alpha, house.seed + px);
    }
    return;
  }

  if (house.style === 'frostcamp') {
    // North-east courtyard compound: main house north facing south
    // (thick walls, small windows, kang chimney), side wings, gate
    // in the south wall, snow yard between.
    scene.quad(P(-w / 2, -d / 2, 2), P(w / 2, -d / 2, 2), P(w / 2, d / 2, 2),
      P(-w / 2, d / 2, 2), '#F2F8FC', alpha, { tex: 'snow', noStroke: true });
    const mainY = -d / 2 + 21, mainW = w - 14, mainD = 42;
    boxAt(0, mainY, 0, mainW, mainD, h, house.wall, 'plaster');
    // Thick-wall buttresses and a stone footing on the main house.
    boxAt(0, mainY + mainD / 2 + 2, 0, mainW + 4, 6, 14, '#9A8A74', 'stone');
    for (const bx of [-mainW / 2 + 4, mainW / 2 - 4])
      boxAt(bx, mainY + mainD / 2 + 3, 0, 11, 9, h * 0.9, '#A89478', 'stone');
    pitched(0, mainY, mainW, mainD, h, rh, house.roof, 'roof', house.wall);
    // Snow blanket over both slopes.
    const hw2 = mainW / 2 + 4, hd2 = mainD / 2 + 4;
    scene.quad(P(-hw2, mainY + hd2, h + 5), P(hw2, mainY + hd2, h + 5),
      P(hw2, mainY + 2, rh + 4), P(-hw2, mainY + 2, rh + 4), '#FFFFFF', alpha * 0.96, { tex: 'snow' });
    scene.quad(P(hw2, mainY - hd2, h + 5), P(-hw2, mainY - hd2, h + 5),
      P(-hw2, mainY - 2, rh + 4), P(hw2, mainY - 2, rh + 4), '#F2F8FC', alpha * 0.96, { tex: 'snow' });
    const mainFace = mainY + mainD / 2 + 1.4;
    // Door porch (门斗) keeps the cold out of the main room.
    boxAt(0, mainFace + 7, 0, 28, 15, 46, house.wall, 'plaster');
    scene.quad(P(-17, mainFace - 1, 54), P(17, mainFace - 1, 54),
      P(17, mainFace + 16, 46), P(-17, mainFace + 16, 46), house.roof, alpha, { tex: 'roof' });
    doorAt(0, mainFace + 15, 16, 36, '#33597E');
    winAt(-mainW * 0.32, mainFace, h * 0.52, 9, 12);
    winAt(mainW * 0.32, mainFace, h * 0.52, 9, 12);
    for (let i = 0; i < 7; i++) { // icicles on the front eave
      const ix = -hw2 * 0.85 + i * hw2 * 0.28, len = 11 + (i % 3) * 4;
      for (let k = 0; k < 5; k++) {
        const a0 = (k / 5) * 6.283, a1 = ((k + 1) / 5) * 6.283;
        scene.tri(P(ix + Math.cos(a0) * 2.4, mainY + hd2 - 1 + Math.sin(a0) * 2.4, h + 1),
          P(ix + Math.cos(a1) * 2.4, mainY + hd2 - 1 + Math.sin(a1) * 2.4, h + 1),
          P(ix, mainY + hd2 - 1, h + 1 - len), '#CFE8F4', alpha * 0.92);
      }
    }
    // Side wings with snow-capped flat roofs.
    for (const sx of [-1, 1]) {
      boxAt(sx * (w / 2 - 12), 10, 0, 24, d * 0.54, rh * 0.5, house.wall, 'plaster', '#FFFFFF');
      boxAt(sx * (w / 2 - 12), 10, rh * 0.5, 28, d * 0.54 + 4, 5, house.roof, 'roof', '#FFFFFF');
    }
    // South gate wall with a gap, gate posts and a little cap roof.
    const gateY = d / 2 - 4, segW = (w - 30) / 2;
    boxAt(-(15 + segW / 2), gateY, 0, segW, 8, 34, '#B8A888', 'stone');
    boxAt(15 + segW / 2, gateY, 0, segW, 8, 34, '#B8A888', 'stone');
    for (const gx of [-16, 16]) boxAt(gx, gateY, 0, 7, 9, 46, '#8A7A66', 'stone');
    scene.quad(P(-22, gateY - 8, 52), P(22, gateY - 8, 52), P(22, gateY, 60), P(-22, gateY, 60),
      house.roof, alpha, { tex: 'roof' });
    scene.quad(P(22, gateY + 8, 52), P(-22, gateY + 8, 52), P(-22, gateY, 60), P(22, gateY, 60),
      house.roof, alpha, { tex: 'roof' });
    for (const sx of [-1, 1]) // wing windows on the south face
      winAt(sx * (w / 2 - 12), 10 + d * 0.27 + 1.4, rh * 0.26, 10, 13);
    boxAt(-8, gateY, 0, 14, 4, 38, '#7A4A26', 'wood'); // gate leaf ajar
    // Firewood stacked in the yard, kang chimney smoking.
    for (let r2 = 0; r2 < 3; r2++) {
      const q = P(-w * 0.36, 18, 0);
      scene.beam([q[0] - 10, q[1], z + 5 + r2 * 8], [q[0] + 10, q[1], z + 5 + r2 * 8], 3.8, '#6D4A2A', alpha);
    }
    chimneyAt(mainW * 0.28, mainY, rh - 18, rh + 18, true);
    return;
  }

  // Brinehaven haicaofang and Pine Hollow mukeleng share a pitched
  // main room; materials and details name the tradition.
  const wallTex = house.style === 'pinehollow' ? 'wood' : 'stone';
  boxAt(0, 0, 0, w + 5, d + 5, 7, '#8A7A66', 'stone'); // footing
  scene.box(house.x, house.y, z, w, d, h, house.wall, yaw, null, alpha, { tex: wallTex });
  pitched(0, 0, w, d, h, rh, house.roof,
    house.style === 'pinehollow' ? 'wood' : 'needle', house.wall);

  if (house.style === 'brinehaven' || house.style === 'fairyisle') {
    // Jiaodong sea-grass house: thick stone walls, small windows,
    // steep layered seagrass thatch with a fat eave and mud ridge.
    for (const t of [0.28, 0.52, 0.76]) { // thatch layer bands
      const ly = (d / 2 + 7) * (1 - t), lz = h + (rh - h) * t + 2.5;
      scene.quad(P(-w / 2 - 6, ly, lz), P(w / 2 + 6, ly, lz),
        P(w / 2 + 6, ly - 7, lz + (rh - h) * 0.1), P(-w / 2 - 6, ly - 7, lz + (rh - h) * 0.1),
        '#57572F', alpha * 0.9, { tex: 'needle' });
      scene.quad(P(w / 2 + 6, -ly, lz), P(-w / 2 - 6, -ly, lz),
        P(-w / 2 - 6, -ly + 7, lz + (rh - h) * 0.1), P(w / 2 + 6, -ly + 7, lz + (rh - h) * 0.1),
        '#57572F', alpha * 0.9, { tex: 'needle' });
    }
    boxAt(0, d / 2 + 6, h - 6, w + 16, 9, 10, '#4E4E2A', 'needle'); // thick eave
    boxAt(0, -d / 2 - 6, h - 6, w + 16, 9, 10, '#4E4E2A', 'needle');
    scene.beam(P(-w / 2 - 7, 0, rh + 3), P(w / 2 + 7, 0, rh + 3), 4.2, '#8A7A5A', alpha); // mud ridge
    door(0, 16, 36, '#1F7A8C');
    win(-w * 0.32, h * 0.55, 10, 14); win(w * 0.32, h * 0.55, 10, 14); // small windows
    // Stone courtyard wall with a gate gap in front.
    const cy2 = d / 2 + 26, segW = (w - 24) / 2;
    boxAt(-(12 + segW / 2), cy2, 0, segW, 6, 20, '#9A8F7D', 'stone');
    boxAt(12 + segW / 2, cy2, 0, segW, 6, 20, '#9A8F7D', 'stone');
    for (let i = 0; i < 3; i++) { // salt sacks and a white pile
      const q = P(w * 0.38, d / 2 + 12 + (i % 2) * 8, 0);
      scene.sphere(q[0], q[1], z + 6 + Math.floor(i / 2) * 9, 8, '#EFE6D2', alpha, 6, 6, 'salt');
    }
    const pile = P(-w * 0.42, d / 2 + 14, 0);
    scene.cone(pile[0], pile[1], z, 14, 17, '#FFFFFF', 8, house.seed, alpha, 'salt');
    // Fishing net hung to dry on the stone front wall, cork buoys
    // along its top rope — the cottage reads as a fisher's home.
    for (let i = 0; i <= 4; i++) {
      const nx = -w * 0.44 + i * w * 0.11;
      scene.beam(P(nx, d / 2 + 3.2, h * 0.88), P(nx + 3, d / 2 + 3.2, h * 0.30), 0.55, '#3E5A4A', alpha * 0.9);
    }
    for (let i = 0; i <= 3; i++) {
      const nz = h * (0.34 + i * 0.18);
      scene.beam(P(-w * 0.44, d / 2 + 3.2, nz), P(0, d / 2 + 3.2, nz - 2), 0.55, '#3E5A4A', alpha * 0.9);
    }
    for (let i = 0; i < 4; i++) {
      const q = P(-w * 0.42 + i * w * 0.13, d / 2 + 5, 0);
      scene.sphere(q[0], q[1], z + h * 0.92, 3.2, i % 2 ? '#C9452C' : '#F2EAD8', alpha);
    }
    if (house.chimney) chimneyAt(w * 0.3, 0, rh - 14, rh + 12, false);
  } else {
    // Mukeleng: whole logs stacked well-log style — horizontal log
    // courses on every wall, log ends crossing at the corners,
    // steep shingle roof with moss, porch and woodpile.
    for (let i = 0; i < 7; i++) {
      const zz = 6 + i * (h - 10) / 6, col = i % 2 ? '#7A5230' : '#8A6238';
      scene.beam(P(-w / 2 - 3, d / 2 + 1, zz), P(w / 2 + 3, d / 2 + 1, zz), 3.4, col, alpha);
      scene.beam(P(w / 2 + 3, -d / 2 - 1, zz), P(-w / 2 - 3, -d / 2 - 1, zz), 3.4, col, alpha);
      scene.beam(P(-w / 2 - 1, -d / 2 - 3, zz), P(-w / 2 - 1, d / 2 + 3, zz), 3.4, col, alpha);
      scene.beam(P(w / 2 + 1, d / 2 + 3, zz), P(w / 2 + 1, -d / 2 - 3, zz), 3.4, col, alpha);
    }
    for (const cx of [-w / 2, w / 2]) for (let i = 0; i < 5; i++) {
      const q = P(cx, d / 2 + 2, 0);
      scene.cylinder(q[0], q[1], z + 6 + i * (h / 5), 4.6, 4.6, 5,
        i % 2 ? '#C9A876' : '#96754E', 7, true, alpha, 'wood');
    }
    door(0, 16, 36, '#4A3626');
    win(-w * 0.30, h * 0.55, 12, 15); win(w * 0.30, h * 0.55, 12, 15);
    // Porch on two posts with a lean-to roof and steps.
    for (const px of [-18, 18]) {
      const q = P(px, d / 2 + 18, 0);
      scene.cylinder(q[0], q[1], z, 2.6, 2.6, 42, '#5A3E22', 6, true, alpha);
    }
    scene.quad(P(-24, d / 2 - 2, 54), P(24, d / 2 - 2, 54),
      P(24, d / 2 + 22, 43), P(-24, d / 2 + 22, 43), house.roof, alpha, { tex: 'wood' });
    boxAt(0, d / 2 + 10, 0, 26, 14, 5, '#8A7A66', 'stone');
    for (let i = 0; i < 4; i++) { // moss on the steep roof
      const mx = -w * 0.38 + i * w * 0.24 + house.seed * 8;
      scene.tri(P(mx, d / 2 + 5, h + 2), P(mx + 16, d / 2 + 5, h + 2),
        P(mx + 8, d * 0.18, h + (rh - h) * 0.68), '#4E7D3A', alpha * 0.85);
    }
    for (let r2 = 0; r2 < 3; r2++) for (let i = 0; i < 4 - r2; i++) {
      const q = P(w * 0.42 + (i - 1.5) * 3, d / 2 + 10 + r2 * 3, 0);
      scene.sphere(q[0], q[1], z + 5 + r2 * 8, 3.8, '#C9A876', alpha, 3.8, 6, 'wood');
    }
    chimneyAt(w * 0.26, 0, rh - 16, rh + 14, false);
  }
}

// Shared town furniture: well, market stalls, drying racks, carts,
// hitching rails, pens, woodpiles, sleds, ice and jars — the
// working centre each settlement plan is built around.
function buildTownProps(scene, state) {
  const focusX = state.screen === 'title' && state.camera.focusX != null ? state.camera.focusX : state.player.x;
  const focusY = state.screen === 'title' && state.camera.focusY != null ? state.camera.focusY : state.player.y;
  for (const prop of state.world.townProps) {
    if (dist(focusX, focusY, prop.x, prop.y) > 1500) continue;
    if (dist(scene.proj.pose.cx, scene.proj.pose.cy, prop.x, prop.y) < 60) continue;
    const z = heightAt(prop.x, prop.y);
    const alpha = occluderAlpha(scene, prop.x, prop.y, 90, 0.07);
    const c = Math.cos(prop.yaw), s = Math.sin(prop.yaw);
    const P = (lx, ly, lz) => [prop.x + lx * c - ly * s, prop.y + lx * s + ly * c, z + lz];
    const boxAt = (lx, ly, lz, bw, bd, bh, col, tex, topCol) => {
      const q = P(lx, ly, 0);
      scene.box(q[0], q[1], z + lz, bw, bd, bh, col, prop.yaw, topCol || null, alpha, tex ? { tex } : undefined);
    };
    if (alpha > 0.5) scene.shadow(prop.x, prop.y, z, 26, 0.15);
    if (prop.kind === 'oboo') {
      // Oboo cairn: stone cone, centre pole, prayer-flag strings.
      scene.cone(prop.x, prop.y, z, 30, 42, '#8A7E6B', 9, prop.seed, alpha, 'stone');
      scene.cylinder(prop.x, prop.y, z + 30, 2.2, 1.6, 62, '#6D4A2A', 6, true, alpha);
      const cols = ['#2E6FB7', '#F2EAD8', '#C9452C', '#2E8B6E', '#F2B33D'];
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * 6.283 + 0.4;
        const ex = prop.x + Math.cos(a) * 52, ey = prop.y + Math.sin(a) * 52;
        scene.beam([prop.x, prop.y, z + 88], [ex, ey, z + 6], 0.9, '#E8DCC0', alpha);
        for (let k = 1; k <= 3; k++) {
          const fx = prop.x + (ex - prop.x) * k / 4, fy = prop.y + (ey - prop.y) * k / 4;
          scene.box(fx, fy, z + 88 - 82 * k / 4 - 7, 9, 2, 12, cols[(i + k) % 5], a, null, alpha);
        }
      }
    } else if (prop.kind === 'well') {
      scene.cylinder(prop.x, prop.y, z, 17, 15, 18, '#9A8F7D', 10, false, alpha, 'stone');
      scene.cylinder(prop.x, prop.y, z + 15, 13, 13, 3, '#1E3A44', 10, true, alpha);
      for (const px of [-16, 16]) {
        const q = P(px, 0, 0);
        scene.cylinder(q[0], q[1], z, 2.4, 2.4, 44, '#6D4A2A', 6, true, alpha);
      }
      scene.beam(P(-16, 0, 40), P(16, 0, 40), 2.2, '#6D4A2A', alpha);
      scene.quad(P(-22, -13, 44), P(22, -13, 44), P(22, 0, 56), P(-22, 0, 56), '#8A6238', alpha, { tex: 'wood' });
      scene.quad(P(22, 13, 44), P(-22, 13, 44), P(-22, 0, 56), P(22, 0, 56), '#8A6238', alpha, { tex: 'wood' });
      scene.beam(P(0, 0, 40), P(0, 0, 24), 0.9, '#4A3626', alpha);
      boxAt(0, 0, 15, 10, 10, 9, '#7A5230', 'wood');
    } else if (prop.kind === 'stall') {
      boxAt(0, 0, 0, 46, 24, 18, '#8A6238', 'wood');
      for (const [px, py] of [[-22, -11], [22, -11], [-22, 11], [22, 11]]) {
        const q = P(px, py, 0);
        scene.cylinder(q[0], q[1], z, 2, 2, 46, '#6D4A2A', 5, true, alpha);
      }
      const cols = ['#C9452C', '#F2EAD8', '#1F7A8C', '#F2B33D'];
      for (let i = 0; i < 4; i++) {
        const x0 = -26 + i * 13;
        scene.quad(P(x0, -16, 46), P(x0 + 13, -16, 46), P(x0 + 13, 0, 58), P(x0, 0, 58),
          cols[(i + Math.floor(prop.seed * 4)) % 4], alpha);
        scene.quad(P(x0 + 13, 16, 46), P(x0, 16, 46), P(x0, 0, 58), P(x0 + 13, 0, 58),
          cols[(i + Math.floor(prop.seed * 4)) % 4], alpha);
      }
      for (let i = 0; i < 5; i++) {
        const q = P(-16 + i * 8, (i % 2) * 8 - 4, 0);
        scene.sphere(q[0], q[1], z + 22, 4.6, cols[i % 4], alpha, 4, 6);
      }
    } else if (prop.kind === 'rack') {
      for (const px of [-24, 24]) {
        const q = P(px, 0, 0);
        scene.cylinder(q[0], q[1], z, 2.2, 2.2, 42, '#6D4A2A', 5, true, alpha);
      }
      scene.beam(P(-26, 0, 40), P(26, 0, 40), 1.8, '#6D4A2A', alpha);
      for (let i = 0; i < 6; i++) {
        const fx = -20 + i * 8;
        scene.tri(P(fx - 3, 0, 39), P(fx + 3, 0, 39), P(fx, 0, 22), i % 2 ? '#B8D4DE' : '#7FB3C4', alpha * 0.95);
      }
    } else if (prop.kind === 'cart') {
      boxAt(0, 0, 14, 52, 30, 8, '#8A6238', 'wood');
      boxAt(0, -14, 22, 52, 4, 14, '#7A5230', 'wood');
      boxAt(0, 14, 22, 52, 4, 14, '#7A5230', 'wood');
      for (const sx of [-1, 1]) {
        const cen = P(0, sx * 17, 15);
        for (let i = 0; i < 8; i++) {
          const a0 = (i / 8) * 6.283, a1 = ((i + 1) / 8) * 6.283;
          scene.tri(cen, P(Math.cos(a0) * 15, sx * 17, 15 + Math.sin(a0) * 15),
            P(Math.cos(a1) * 15, sx * 17, 15 + Math.sin(a1) * 15), '#5A3E22', alpha);
        }
      }
      scene.beam(P(26, -8, 16), P(52, -12, 8), 2, '#6D4A2A', alpha);
      scene.beam(P(26, 8, 16), P(52, 12, 8), 2, '#6D4A2A', alpha);
      for (let i = 0; i < 3; i++) {
        const q = P(-14 + i * 14, 0, 0);
        scene.sphere(q[0], q[1], z + 28, 9, '#EFE6D2', alpha, 7, 6, 'salt');
      }
    } else if (prop.kind === 'crates') {
      boxAt(-10, 0, 0, 20, 20, 18, '#A87C4A', 'wood');
      boxAt(12, 4, 0, 18, 18, 16, '#96754E', 'wood');
      boxAt(0, 2, 18, 17, 17, 15, '#B8915C', 'wood');
    } else if (prop.kind === 'hitch') {
      for (const px of [-26, 0, 26]) {
        const q = P(px, 0, 0);
        scene.cylinder(q[0], q[1], z, 2.4, 2.4, 26, '#6D4A2A', 5, true, alpha);
      }
      scene.beam(P(-28, 0, 24), P(28, 0, 24), 2, '#8A6238', alpha);
      scene.beam(P(-28, 0, 14), P(28, 0, 14), 1.6, '#8A6238', alpha);
    } else if (prop.kind === 'pen') {
      const pts = [[-42, -30], [42, -30], [42, 30], [-42, 30]];
      for (let i = 0; i < 4; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % 4];
        for (let k = 0; k <= 3; k++) {
          const q = P(x0 + (x1 - x0) * k / 3, y0 + (y1 - y0) * k / 3, 0);
          scene.box(q[0], q[1], z, 3.4, 3.4, 17, '#8A6238', prop.yaw, null, alpha, { tex: 'wood' });
        }
        scene.beam(P(x0, y0, 14), P(x1, y1, 14), 1.7, '#8A6238', alpha);
        scene.beam(P(x0, y0, 8), P(x1, y1, 8), 1.5, '#8A6238', alpha);
      }
      scene.cone(prop.x, prop.y, z, 20, 26, '#D9B96A', 8, prop.seed, alpha, 'dirt');
    } else if (prop.kind === 'woodpile') {
      for (let r2 = 0; r2 < 4; r2++) for (let i = 0; i < 5 - r2; i++) {
        const q = P((i - 2 + r2 * 0.5) * 9, 0, 0);
        scene.beam([q[0], q[1] - 16, z + 5 + r2 * 8], [q[0], q[1] + 16, z + 5 + r2 * 8],
          3.8, r2 % 2 ? '#7A5230' : '#8A6238', alpha);
      }
    } else if (prop.kind === 'sled') {
      for (const sy of [-13, 13]) {
        scene.beam(P(-30, sy, 4), P(24, sy, 4), 2.4, '#5A3E22', alpha);
        scene.beam(P(24, sy, 4), P(34, sy, 13), 2.4, '#5A3E22', alpha);
      }
      boxAt(0, 0, 9, 52, 30, 6, '#8A6238', 'wood');
      for (let i = 0; i < 3; i++) {
        const q = P(-15 + i * 15, 0, 0);
        scene.sphere(q[0], q[1], z + 20, 9, '#D8C69C', alpha, 7, 6, 'plaster');
      }
    } else if (prop.kind === 'ice') {
      for (let i = 0; i < 4; i++)
        boxAt(-18 + (i % 2) * 24, -10 + Math.floor(i / 2) * 20, Math.floor(i / 3) * 16,
          22, 18, 16, '#CFE8F4', 'snow');
    } else if (prop.kind === 'jars') {
      for (let i = 0; i < 4; i++) {
        const q = P(-18 + i * 12, (i % 2) * 10 - 5, 0);
        scene.cylinder(q[0], q[1], z, 7, 5, 16 + (i % 2) * 5, '#B3542E', 8, true, alpha, 'plaster');
      }
    }
  }
}

// Pine model (Gemini, zhi: no cones): a 6-segment bent trunk,
// 24 branches in 6 whorls of 4, and 25 flattened needle pads
// (one at each branch tip + the crown pad). Far trees drop to
// fewer whorls (LOD) but keep the same construction — never a cone.
function buildPine(scene, x, y, z, H, seed, greens, alpha, time, detail) {
  const sway = Math.sin(time * 1.1 + seed * 9) * 1.1;
  const leanA = seed * Math.PI * 2;
  const lean = H * (0.04 + seed * 0.055);
  const trunkPts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const bend = Math.sin(t * Math.PI * 0.72) * lean + sway * t * t;
    trunkPts.push([x + Math.cos(leanA) * bend, y + Math.sin(leanA) * bend, z + H * t]);
  }
  const trunkSegs = detail >= 1 ? 6 : 3;
  for (let i = 0; i < trunkSegs; i++) {
    const a = trunkPts[Math.floor((i / trunkSegs) * 6)];
    const b = trunkPts[Math.floor(((i + 1) / trunkSegs) * 6)];
    scene.beam(a, b, 3.4 - i * (2.1 / trunkSegs), '#5A3E22', alpha);
  }
  const whorls = detail >= 2 ? 6 : detail === 1 ? 4 : 3;
  const perWhorl = detail >= 2 ? 4 : detail === 1 ? 3 : 3;
  for (let wI = 0; wI < whorls; wI++) {
    const t = 0.34 + (wI / Math.max(1, whorls - 1)) * 0.56; // 0.34..0.90 of height
    const seg = Math.min(5, Math.floor(t * 6));
    const base = trunkPts[seg];
    const baseZ = z + H * t;
    const len = H * (0.34 - t * 0.24);
    for (let b = 0; b < perWhorl; b++) {
      const ang = seed * 6.28 + wI * 2.4 + (b / perWhorl) * Math.PI * 2;
      const droop = H * 0.035 * (1 - t);
      const tip = [base[0] + Math.cos(ang) * len, base[1] + Math.sin(ang) * len,
        baseZ - droop + H * 0.045];
      const mid = [base[0] + Math.cos(ang) * len * 0.55, base[1] + Math.sin(ang) * len * 0.55,
        baseZ - droop * 1.5];
      scene.beam([base[0], base[1], baseZ], mid, 1.55 - t * 0.7, '#4E3620', alpha);
      scene.beam(mid, tip, 1.05 - t * 0.5, '#4E3620', alpha);
      const padLen = len * 0.44, padWid = len * 0.28;
      const col = greens[(wI + b) % greens.length];
      // Thin flat pads with air between whorls: layered branches,
      // never a solid cone silhouette.
      const px = tip[0] - Math.cos(ang) * padLen * 0.18;
      const py = tip[1] - Math.sin(ang) * padLen * 0.18;
      scene.pad(px, py, tip[2] + 1.6, ang, padLen, padWid, 1.5 - t * 0.5, col, alpha,
        detail >= 2 ? 8 : detail === 1 ? 6 : 5, detail >= 1);
      // Solid needle clusters: every tip up close, alternate
      // whorls at mid range, none far — volume where it reads.
      if (detail >= 2 || (detail === 1 && wI % 2 === 0)) {
        scene.cluster(px, py, tip[2] + 2.4, padLen * 0.52, col, alpha, seed + wI * 0.37 + b * 0.61);
      }
    }
  }
  // Crown pad (the 25th on full detail).
  const topPt = trunkPts[6];
  scene.pad(topPt[0], topPt[1], topPt[2] + 1.6, leanA, H * 0.085, H * 0.065, 1.6,
    greens[greens.length - 1], alpha, detail >= 2 ? 8 : 6, detail >= 1);
  if (detail >= 1) scene.cluster(topPt[0], topPt[1], topPt[2] + 3, H * 0.07, greens[greens.length - 1], alpha, seed + 2.2);
}

function buildTree(scene, tree, time) {
  if (dist(scene.proj.pose.cx, scene.proj.pose.cy, tree.x, tree.y) < 88) return; // canopy never swallows the camera
  const z = heightAt(tree.x, tree.y);
  if (dist(scene.state.player.x, scene.state.player.y, tree.x, tree.y) < 760) {
    scene.shadow(tree.x, tree.y, z, 30 * (tree.s || 1), 0.17);
  }
  const sway = Math.sin(time * 1.1 + tree.seed * 9) * 0.9;
  const alpha = occluderAlpha(scene, tree.x, tree.y, 105, 0.07);
  const isPine = tree.kind === 'darkpine' || tree.kind === 'snowpine';
  const big = tree.seed > 0.9 && tree.kind !== 'cactus' && tree.kind !== 'palm';
  // Pine 5.29 m (big pine ~7.1 m); other trees scaled 0.70 overall.
  let H = isPine
    ? PINE_M * M * (0.86 + tree.seed * 0.28) * (big ? 1.34 : 1)
    : 4 * M * 0.7 * (tree.s / 0.81) * (big ? 1.5 : 1);
  if (tree.kind === 'cactus') {
    scene.cylinder(tree.x, tree.y, z, 4.4, 3.3, H * 0.52, '#3E7D4E', 6, true, alpha);
    // Arms grow out of the trunk on horizontal elbows — never a
    // free-standing green post beside the cactus (audit).
    scene.beam([tree.x + 2, tree.y, z + H * 0.24], [tree.x + 9, tree.y, z + H * 0.24], 2.6, '#478A57', alpha);
    scene.cylinder(tree.x + 9, tree.y, z + H * 0.24, 2.9, 2.4, H * 0.24, '#478A57', 6, true, alpha);
    scene.beam([tree.x - 2, tree.y, z + H * 0.34], [tree.x - 8, tree.y, z + H * 0.34], 2.3, '#3E7D4E', alpha);
    scene.cylinder(tree.x - 8, tree.y, z + H * 0.34, 2.6, 2.1, H * 0.18, '#3E7D4E', 6, true, alpha);
    scene.sphere(tree.x, tree.y, z + H * 0.55, 3, '#E07856', alpha);
    return;
  }
  if (tree.kind === 'palm') {
    scene.cylinder(tree.x, tree.y, z, 3.1, 2.1, H * 0.78, '#8A6238', 6, true, alpha);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + tree.seed * 3;
      scene.tri([tree.x + sway, tree.y, z + H * 0.82],
        [tree.x + Math.cos(a) * H * 0.42, tree.y + Math.sin(a) * H * 0.42, z + H * 0.62],
        [tree.x + Math.cos(a + 0.5) * H * 0.36, tree.y + Math.sin(a + 0.5) * H * 0.36, z + H * 0.68],
        i % 2 ? '#358A50' : '#3E9E5F', alpha, { doubleSided: true });
    }
    return;
  }
  const greens = {
    darkpine: ['#173D28', '#1D4A30', '#265C3A'],
    snowpine: ['#2E5C6E', '#3A6E82', '#DCEEF6'],
    blossom: ['#E8A0B4', '#F2B8C6', '#D98CA6'],
    round: ['#4E8A3A', '#5C9A44', '#427A32'],
  }[tree.kind] || ['#4E8A3A', '#5C9A44', '#427A32'];
  if (isPine) {
    const d = dist(scene.state.player.x, scene.state.player.y, tree.x, tree.y);
    const detail = d < 560 ? 2 : d < 940 ? 1 : 0;
    buildPine(scene, tree.x, tree.y, z, H, tree.seed, greens, alpha, time, detail);
  } else {
    const d = dist(scene.state.player.x, scene.state.player.y, tree.x, tree.y);
    const seg = d < 560 ? 8 : d < 940 ? 6 : 5;
    scene.cylinder(tree.x, tree.y, z, 3.1, 2.2, H * 0.4, '#6D4A2A', 6, true, alpha);
    // Layered canopy pads, same construction as the pines.
    scene.pad(tree.x + sway, tree.y, z + H * 0.56, tree.seed * 6.28, H * 0.34, H * 0.3, H * 0.07, greens[1], alpha, seg, d < 940);
    scene.pad(tree.x - H * 0.1 + sway, tree.y + H * 0.05, z + H * 0.72, tree.seed * 4, H * 0.28, H * 0.25, H * 0.065, greens[0], alpha, seg, d < 940);
    scene.pad(tree.x + H * 0.08 + sway, tree.y - H * 0.04, z + H * 0.87, tree.seed * 9, H * 0.2, H * 0.18, H * 0.055, greens[2], alpha, seg, d < 940);
    // Solid canopy clusters give the crown real volume (near/mid).
    if (d < 940) {
      scene.cluster(tree.x + sway, tree.y, z + H * 0.6, H * 0.3, greens[1], alpha, tree.seed);
      if (d < 560) {
        scene.cluster(tree.x - H * 0.12 + sway, tree.y + H * 0.06, z + H * 0.76, H * 0.24, greens[0], alpha, tree.seed + 1.3);
        scene.cluster(tree.x + H * 0.09 + sway, tree.y - H * 0.05, z + H * 0.9, H * 0.18, greens[2], alpha, tree.seed + 2.6);
      }
    }
  }
}

function buildTower(scene, tower, lit, time) {
  const z = heightAt(tower.x, tower.y);
  const top = TOWER_M * M; // 7.06 m
  // Octagonal shaft with stacked colour bands (banner / salt-white).
  scene.shadow(tower.x, tower.y, z, 44, 0.20);
  scene.cylinder(tower.x, tower.y, z, 30, 25, top * 0.42, '#E8E0CC', 8, true, 1, 'stone');
  scene.cylinder(tower.x, tower.y, z + top * 0.42, 25.6, 24, top * 0.13, tower.banner, 8, false);
  scene.cylinder(tower.x, tower.y, z + top * 0.55, 24, 22.5, top * 0.16, '#E8E0CC', 8, false, 1, 'stone');
  scene.cylinder(tower.x, tower.y, z + top * 0.71, 23.2, 22.4, top * 0.07, tower.banner, 8, false);
  scene.box(tower.x, tower.y + 27, z, 19, 11, 36, '#6D4A2A', 0, null, 1, { tex: 'wood' });
  // Gallery disc + lamp room: glass drum, frame posts, cone cap.
  const lampZ = z + top * 0.78;
  scene.cylinder(tower.x, tower.y, lampZ - 4, 29, 29, 4.5, '#8A6238', 8, true, 1, 'wood');
  scene.cylinder(tower.x, tower.y, lampZ, 19, 19, top * 0.13, lit ? '#FFD98A' : '#9FB4BC', 8, false, lit ? 0.96 : 0.9);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    scene.box(tower.x + Math.cos(a) * 19.5, tower.y + Math.sin(a) * 19.5,
      lampZ - 1, 3.4, 3.4, top * 0.13 + 2, '#5A4230', a);
  }
  scene.cylinder(tower.x, tower.y, lampZ + top * 0.13, 22, 22, 3.5, '#8A6238', 8, true, 1, 'wood');
  scene.cone(tower.x, tower.y, lampZ + top * 0.13 + 3, 26, top * 0.09, '#8A4A3A', 8, 0, 1, 'roof');
  const pulse = 1 + Math.sin(time * 2.6) * 0.12;
  if (lit) {
    // Volumetric pillar: three nested translucent shells (wide
    // faint halo, mid body, bright core) + lamp halo + a rotating
    // crossed-wedge beam shaft + warm pool of light on the ground.
    scene.sphere(tower.x, tower.y, lampZ + top * 0.065, 9.5 * pulse, '#FFE9B0');
    scene.sphere(tower.x, tower.y, lampZ + top * 0.065, 19 * pulse, '#FFD98A', 0.30,
      19 * pulse, 8, null, true);
    scene.cylinder(tower.x, tower.y, z + top, 17, 44, 720, '#FFE9B0', 10, false, 0.13, null, true);
    scene.cylinder(tower.x, tower.y, z + top, 11, 29, 720, '#FFE9B0', 10, false, 0.22, null, true);
    scene.cylinder(tower.x, tower.y, z + top, 6, 16, 720, '#FFF3C8', 8, false, 0.38, null, true);
    const beamAng = time * 0.45 + tower.x * 0.0011;
    scene.beamShaft(tower.x, tower.y, lampZ + top * 0.065, beamAng, 580, 7, 46, '#FFE9B0', 0.20);
    scene.beamShaft(tower.x, tower.y, lampZ + top * 0.065, beamAng + Math.PI, 580, 7, 46, '#FFE9B0', 0.14);
    scene.glowDisc(tower.x, tower.y, z, 96, '#FFC978', 0.20);
  } else {
    scene.sphere(tower.x, tower.y, lampZ + top * 0.065, 6.5, '#8A94A0');
  }
}

function buildLandmark(scene, lm, time, sixthLit = false) {
  const z = heightAt(lm.x, lm.y);
  if (lm.kind === 'lighthouse') {
    scene.shadow(lm.x, lm.y, z, 46, 0.18);
    scene.cylinder(lm.x, lm.y, z, 30, 21, 250, '#F4EFE2', 8, true, 1, 'stone');
    scene.cylinder(lm.x, lm.y, z + 92, 26.5, 24.5, 44, '#D94F3D', 8, false, 1, 'stone');
    scene.cylinder(lm.x, lm.y, z + 184, 23, 21.5, 40, '#D94F3D', 8, false, 1, 'stone');
    scene.sphere(lm.x, lm.y, z + 268, 15, '#FFD98A');
    scene.sphere(lm.x, lm.y, z + 268, 30, '#FFD98A', 0.26, 30, 8, null, true);
    scene.cone(lm.x, lm.y, z + 278, 23, 36, '#33597E', 8, 0, 1, 'roof');
    scene.beamShaft(lm.x, lm.y, z + 268, time * 0.6, 640, 9, 58, '#FFF3C8', 0.12);
    scene.glowDisc(lm.x, lm.y, z, 84, '#FFC978', 0.13);
  } else if (lm.kind === 'windmill') {
    scene.shadow(lm.x, lm.y, z, 48, 0.18);
    scene.cylinder(lm.x, lm.y, z, 36, 24, 170, '#E8DCC2', 8, true, 1, 'plaster');
    scene.cone(lm.x, lm.y, z + 170, 32, 48, '#B3542E', 8, 0, 1, 'roof');
    const a = time * 0.7;
    for (let i = 0; i < 4; i++) {
      const ang = a + (i * Math.PI) / 2;
      scene.box(lm.x + Math.cos(ang) * 58, lm.y - 32, z + 170 + Math.sin(ang) * 58, 17, 5, 104, '#F1EBDD', 0);
    }
  } else if (lm.kind === 'giantpine') {
    buildPine(scene, lm.x, lm.y, z, PINE_M * M * 2.1, 0.37,
      ['#173D28', '#1D4A30', '#265C3A'], 1, time, 2);
  } else if (lm.kind === 'cave') {
    scene.sphere(lm.x, lm.y, z + 20, 58, '#6E7A84', 1, 44, 6, 'stone');
    scene.box(lm.x, lm.y + 58, z, 44, 18, 62, '#14181E');
    scene.cone(lm.x - 40, lm.y + 40, z, 13, 44, '#9ADBE8', 6, 0, 1, 'salt');
    scene.cone(lm.x + 44, lm.y + 34, z, 10, 34, '#B8EAF4', 6, 0, 1, 'salt');
    scene.glowDisc(lm.x, lm.y + 44, z, 70, '#7FE3DC', 0.12);
  } else if (lm.kind === 'peak') {
    scene.cone(lm.x, lm.y, z - 10, 260, 420, '#7A8694', 8, 0.4, 1, 'stone');
    scene.cone(lm.x, lm.y, z + 270, 96, 150, '#F4FAFE', 8, 0.4, 1, 'snow');
  } else if (lm.kind === 'oasis') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      buildTree(scene, { x: lm.x + Math.cos(a) * 90, y: lm.y + Math.sin(a) * 70, kind: 'palm', s: 1.15, seed: i * 0.37 }, time);
    }
  } else if (lm.kind === 'island') {
    // Fairy Isle five-tier pagoda （宝塔） on the island crown:
    // octagonal white tiers, vermilion rails, dark teal flying-eave
    // roofs shrinking skyward, gold spire — plus east timber pier.
    scene.shadow(lm.x, lm.y, z, 68, 0.18);
    scene.cylinder(lm.x, lm.y, z, 58, 63, 16, '#8A7A66', 8, true, 1, 'stone');
    let tz = z + 16, tr = 44;
    for (let tier = 0; tier < 5; tier++) {
      scene.cylinder(lm.x, lm.y, tz, tr, tr * 0.94, 46, tier % 2 ? '#F7F1E2' : '#F2EAD8', 8, true, 1, 'plaster');
      scene.cylinder(lm.x, lm.y, tz + 42, tr + 6, tr + 6, 6, '#B23A2E', 8, false, 1, 'wood');
      // flying eave roof: wide flat cone with upturned corner tips
      scene.cone(lm.x, lm.y, tz + 47, tr + 21, 24, '#234E52', 8, Math.PI / 8, 1, 'roof');
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const ex = lm.x + Math.cos(a) * (tr + 21), ey = lm.y + Math.sin(a) * (tr + 21);
        scene.beam([ex, ey, tz + 49], [ex + Math.cos(a) * 10, ey + Math.sin(a) * 10, tz + 63], 2.2, '#234E52', 1);
        scene.sphere(ex + Math.cos(a) * 10, ey + Math.sin(a) * 10, tz + 64, 2.8, '#D8A94E');
        // wind bells under the eaves
        scene.sphere(lm.x + Math.cos(a) * (tr + 15), lm.y + Math.sin(a) * (tr + 15), tz + 43, 3, '#D8A94E');
      }
      // lit window on the south face of each tier; when the sixth
      // tower is lit every tier burns brighter with a halo.
      scene.box(lm.x, lm.y + tr * 0.94, tz + 14, 13, 3, 22, sixthLit ? '#FFE9A8' : '#FFC978', 0);
      if (sixthLit) scene.sphere(lm.x, lm.y + tr * 0.94, tz + 25, 16, '#FFD98A', 0.30, 16, 8, null, true);
      tz += 64; tr *= 0.84;
    }
    scene.beam([lm.x, lm.y, tz], [lm.x, lm.y, tz + 56], 3, '#8A6D2E', 1);
    scene.sphere(lm.x, lm.y, tz + 28, 7.5, '#D8A94E');
    scene.sphere(lm.x, lm.y, tz + 46, 5.2, '#FFD98A');
    scene.cone(lm.x, lm.y, tz + 52, 6, 22, '#D8A94E', 6, 0, 1, 'roof');
    scene.glowDisc(lm.x, lm.y, z, sixthLit ? 150 : 76, '#FFC978', sixthLit ? 0.26 : 0.12);
    if (sixthLit) {
      // The sixth tower lit: gold pillar shells like the town
      // towers, taller, plus a pulsing crown halo at the spire.
      const pulse = 1 + Math.sin(time * 2.6) * 0.12;
      scene.sphere(lm.x, lm.y, tz + 36, 17 * pulse, '#FFE9B0');
      scene.sphere(lm.x, lm.y, tz + 36, 34 * pulse, '#FFD98A', 0.28, 34 * pulse, 8, null, true);
      scene.cylinder(lm.x, lm.y, tz + 44, 19, 48, 820, '#FFE9B0', 10, false, 0.18, null, true);
      scene.cylinder(lm.x, lm.y, tz + 44, 12, 32, 820, '#FFE9B0', 10, false, 0.30, null, true);
      scene.cylinder(lm.x, lm.y, tz + 44, 7, 18, 820, '#FFF3C8', 8, false, 0.50, null, true);
      const beamAng = time * 0.4;
      scene.beamShaft(lm.x, lm.y, tz + 36, beamAng, 640, 8, 52, '#FFE9B0', 0.20);
      scene.beamShaft(lm.x, lm.y, tz + 36, beamAng + Math.PI, 640, 8, 52, '#FFE9B0', 0.14);
    }
    scene.box(465, 1050, 4, 150, 42, 9, '#8A6238', 0, '#A87C4A', 1, { bias: -60, tex: 'wood' });
    for (let x = 410; x <= 525; x += 38) for (const sy of [-17, 17]) {
      scene.cylinder(x, 1050 + sy, -8, 3, 3, 24, '#5A3E22', 6, true, 1, 'wood');
    }
  } else if (lm.kind === 'whalebone') {
    for (let i = 0; i < 7; i++) {
      const t = i / 6, ang = Math.PI * t;
      scene.box(lm.x - 90 + t * 180, lm.y, z + Math.sin(ang) * 96, 13, 13, 60, '#F1EBDD', 0);
    }
  }
}

// Minecraft-style blocky person (zhi: reference Minecraft character
// modelling). Classic 32-pixel-unit proportions, exactly:
// head 8x8x8, torso 8 wide x 12 tall x 4 deep, arms and legs
// 4x12x4 — pixel face, pixel clothing and a slightly oversized
// hair/hat/jacket overlay layer, all sharp boxes, no spheres.
// Local axes: lx = character's right, ly = forward (face side).
// Callers pass yaw = heading - PI/2 so +ly faces the heading and
// the back (backpack, hair back panel) faces the chase camera.
function mixHex(hex, other, t) {
  const a = hexRgb(hex), b = hexRgb(other);
  const m = (i) => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0');
  return `#${m(0)}${m(1)}${m(2)}`;
}

function buildPerson(scene, x, y, opts) {
  const { coat, skin, hair, hat, scale = 1, phase = 0, moving = false, yaw = 0, trim, zOff = 0, seated = false, hairStyle, prop, look = {} } = opts;
  const z = heightAt(x, y) + zOff;
  const sc = scale * (PERSON_M * M / 90.5); // authored 90.5u tall -> 1.26 m
  const U = 90.5 / 32;                     // one Minecraft pixel, authored units
  const bob = moving ? Math.abs(Math.sin(phase)) * 2.2 : 0;
  const swing = moving ? Math.sin(phase) * 0.5 : Math.sin(phase * 0.4) * 0.03;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const R = [c, s, 0];                     // character right
  const F = [-s, c, 0];                    // character forward
  const P = (lx, ly) => [x + lx * c - ly * s, y + lx * s + ly * c];
  const hairCol = hair || '#3A2A1E';
  const trimCol = trim || '#D8A94E';
  const pants = look.pants || mixHex(coat, '#2E3440', 0.55);
  const boots = '#3A2C22';
  const coatDark = mixHex(coat, '#000000', 0.22);

  // Axis-aligned (yaw only) box in authored pixel units:
  // centre lx/ly, base height lz, size w/d/h — all in pixels.
  const boxPx = (lx, ly, lz, w, d, h, col) => {
    const q = P(lx * U * sc, ly * U * sc);
    scene.box(q[0], q[1], z + (lz * U + bob) * sc, w * U * sc, d * U * sc, h * U * sc, col, yaw);
  };
  // Pitched limb segment: pivot (lx, lz px), swings forward by
  // `angle` around the right axis; segment spans [from, to] pixels
  // down the limb from the pivot. 4x4 cross-section, sharp box.
  const limb = (lx, lz, angle, from, to, col, w = 4, d = 4) => {
    const up = [F[0] * -Math.sin(angle), F[1] * -Math.sin(angle), Math.cos(angle)];
    const fwd = [F[0] * Math.cos(angle), F[1] * Math.cos(angle), Math.sin(angle)];
    const mid = (from + to) / 2;
    const base = P(lx * U * sc, 0);
    const ctr = [
      base[0] - up[0] * mid * U * sc,
      base[1] - up[1] * mid * U * sc,
      z + (lz * U + bob) * sc - up[2] * mid * U * sc,
    ];
    const corner = (a, b, cc) => [
      ctr[0] + (R[0] * a + fwd[0] * b + up[0] * cc) * U * sc,
      ctr[1] + (R[1] * a + fwd[1] * b + up[1] * cc) * U * sc,
      ctr[2] + (R[2] * a + fwd[2] * b + up[2] * cc) * U * sc,
    ];
    const hw = w / 2, hd = d / 2, hh = (to - from) / 2;
    const Q = (a, b, cc, e, f, g, h2, i, j, k, l, m) => scene.quad(
      corner(a, b, cc), corner(e, f, g), corner(h2, i, j), corner(k, l, m), col);
    Q(-hw, -hd, hh, hw, -hd, hh, hw, hd, hh, -hw, hd, hh);       // top
    Q(-hw, hd, -hh, hw, hd, -hh, hw, hd, hh, -hw, hd, hh);       // front
    Q(hw, -hd, -hh, -hw, -hd, -hh, -hw, -hd, hh, hw, -hd, hh);   // back
    Q(hw, hd, -hh, hw, -hd, -hh, hw, -hd, hh, hw, hd, hh);       // right
    Q(-hw, -hd, -hh, -hw, hd, -hh, -hw, hd, hh, -hw, -hd, hh);   // left
    Q(-hw, hd, -hh, hw, hd, -hh, hw, -hd, -hh, -hw, -hd, -hh);   // bottom
  };

  // ---- Legs 4x12x4 (pants 9px + boots 3px), hip pivot at 12px.
  for (const side of [1, -1]) {
    const a = seated ? 1.35 : (side > 0 ? swing : -swing);
    const lx = seated ? side * 3.4 : side * 2;
    limb(lx, 12, a, 0, 9, pants);
    limb(lx, 12, a, 9, 12, boots);
    // boot toe pixel row at the front of the foot
    if (!seated) limb(lx, 12, a, 10.6, 12, mixHex(boots, '#000000', 0.3), 4, 4.6);
  }
  // ---- Torso 8x12x4 (12..24px) + jacket overlay + pixel clothing.
  boxPx(0, 0, 12, 8, 4, 12, coat);
  const sil = look.silhouette;
  if (sil === 'robe' || sil === 'dress') {
    // Long overlay skirt over the hips, hem trim row.
    boxPx(0, 0, 7.5, 9.6, 5.6, 7.5, coat);
    boxPx(0, 0, 7.5, 9.8, 5.8, 1, trimCol);
  } else if (sil === 'cloak') {
    boxPx(0, -2.6, 6, 8.6, 1.2, 17, coatDark);          // back panel
    boxPx(0, 0, 21.5, 8.8, 4.8, 2.5, coatDark);         // shoulder cape
  } else if (sil === 'parka' || sil === 'broad') {
    boxPx(0, 0, 12.5, 9.2, 5.2, 11, coat);              // puffy overlay
    if (sil === 'parka') boxPx(0, 0, 12.5, 9.4, 5.4, 1.4, '#FFFFFF');
  } else {
    boxPx(0, 0, 12.5, 8.7, 4.7, 7, coatDark);           // jacket overlay, lower torso
  }
  // Pixel clothing on the chest front (ly = +2 face).
  const pxF = (lx, lz, w, h, col) => boxPx(lx, 2.12, lz, w, 0.35, h, col);
  pxF(0, 22.8, 8, 1.2, trimCol);                        // collar row
  pxF(0, 21.4, 2, 1.4, skin);                           // neckline
  pxF(0, 14.5, 1, 6.5, coatDark);                       // placket
  for (const bz of [19.5, 17.5, 15.5]) pxF(0, bz, 1, 1, trimCol); // buttons
  pxF(0, 12.6, 8, 1.6, '#3A2C22');                      // belt
  pxF(0, 12.6, 2, 1.6, '#F2B33D');                      // buckle
  if (sil === 'vest') { pxF(-2.6, 14.5, 2.4, 8.5, trimCol); pxF(2.6, 14.5, 2.4, 8.5, trimCol); }
  if (sil === 'wrap') for (let i = 0; i < 6; i++) pxF(-3 + i * 1.2, 20.5 - i * 1.1, 1.6, 1.6, trimCol);
  if (look.apron) {
    pxF(0, 13, 5.6, 9, look.apron);
    pxF(0, 15, 3.4, 2.4, mixHex(look.apron, '#FFFFFF', 0.25)); // pocket
    pxF(0, 21.6, 5.6, 1, mixHex(look.apron, '#000000', 0.2));  // bib strap row
  }
  // Back pixel detail: jacket back stripe (what the camera sees).
  boxPx(0, -2.12, 20.5, 6, 0.35, 1.2, trimCol);
  boxPx(0, -2.12, 14, 1.2, 0.35, 5.5, coatDark);
  // Scarf overlay ring + tail down the back.
  boxPx(0, 0, 23.2, 8.8, 4.8, 1.6, trimCol);
  boxPx(1.6, -2.7, 16.5, 2.4, 0.7, 6.5, trimCol);

  // ---- Arms 4x12x4 at lx=+-6, shoulder pivot 24px:
  // sleeve 8px, cuff 1px, hand 3px skin.
  for (const side of [1, -1]) {
    const a = seated ? 0.5 : (side > 0 ? -swing : swing);
    limb(side * 6, 24, a, 0, 8, coat);
    limb(side * 6, 24, a, 8, 9, trimCol);
    limb(side * 6, 24, a, 9, 12, skin);
  }

  // ---- Backpack overlay (protagonist): box pack + flap + roll.
  if (opts.backpack) {
    boxPx(0, -3.6, 14, 7, 3, 9, '#7A4A2A');
    boxPx(0, -5.2, 19.5, 7.2, 0.5, 3.5, '#96603A');
    boxPx(-2.4, 2.15, 15, 1.4, 0.4, 7.5, '#5A3A20');    // straps
    boxPx(2.4, 2.15, 15, 1.4, 0.4, 7.5, '#5A3A20');
    boxPx(1.8, -3.6, 23, 5.5, 2.2, 2.2, '#F1EBDD');     // rolled map
  }

  // ---- Head 8x8x8 (24..32px) + pixel face on the front.
  boxPx(0, 0, 24, 8, 8, 8, skin);
  const facePx = (lx, lz, w, h, col) => boxPx(lx, 4.12, lz, w, 0.35, h, col);
  // Eyes: white + iris, two pixels each (classic skin layout).
  for (const side of [1, -1]) {
    facePx(side * 2.5, 27.6, 1, 1.4, '#FFFFFF');
    facePx(side * 1.5, 27.6, 1, 1.4, look.eye || '#3B2A1E');
    facePx(side * 2, 29.3, 2.2, 0.8, hairCol);          // brows
    facePx(side * 3.4, 26.2, 1.1, 1.1, 'rgba(220,120,90,0.55)'); // cheek
  }
  facePx(0, 26.3, 1.2, 1.3, mixHex(skin, '#B97A4E', 0.45)); // nose
  facePx(0, 25.1, 2.2, 0.9, '#9A5A48');                 // mouth
  if (look.beard) {
    facePx(0, 24, 7.6, 1.6, look.beard);                // jaw beard
    facePx(-3.3, 25.4, 1.4, 2.6, look.beard);
    facePx(3.3, 25.4, 1.4, 2.6, look.beard);
    facePx(0, 25.9, 3.4, 0.8, look.beard);              // moustache
    boxPx(0, -4.05, 24, 7.6, 0.3, 1.6, look.beard);
  }
  if (look.glasses) {
    for (const side of [1, -1]) {
      facePx(side * 2, 29.2, 3.2, 0.55, '#241A12');
      facePx(side * 2, 27.1, 3.2, 0.55, '#241A12');
      facePx(side * 3.45, 27.1, 0.55, 2.6, '#241A12');
      facePx(side * 0.55, 27.1, 0.55, 2.6, '#241A12');
    }
    facePx(0, 28.4, 1.4, 0.55, '#241A12');              // bridge
  }

  // ---- Hair overlay: cap + back/side panels per style, all
  // slightly larger than the head box (Minecraft hat layer).
  const hairBack = (lz, h) => {
    boxPx(0, -4.05, lz, 8.7, 0.7, h, hairCol);           // back panel
    for (const lx of [-3, -1, 1, 3])                     // pixel strands
      boxPx(lx, -4.45, lz + 0.4, 1.1, 0.25, h - 0.8, mixHex(hairCol, '#FFFFFF', 0.16));
  };
  const hairCap = (drop = 2.4) => {
    boxPx(0, 0, 32 - drop, 8.7, 8.7, drop + 0.35, hairCol);
    hairBack(24.6, 7.4 - drop);
  };
  const fringe = (rows) => { for (const [lx, w] of rows) facePx(lx, 30.2, w, 1.8, hairCol); };
  if (hairStyle === 'bald') {
    facePx(-1.6, 30.6, 2.4, 1, mixHex(skin, '#FFFFFF', 0.35)); // shine
  } else if (hairStyle === 'mohawk') {
    boxPx(0, 0, 31.4, 2.2, 8.7, 2.6, hairCol);
    boxPx(0, -4.05, 27, 2.2, 0.7, 4.6, hairCol);
  } else if (hairStyle === 'curly') {
    hairCap(2.8);
    for (const [lx, ly] of [[-3, 3], [0, 3.6], [3, 3], [-3.6, 0], [3.6, 0], [-2, -3.4], [2.4, -3.4]])
      boxPx(lx, ly, 31.6, 2.6, 2.6, 1.8, hairCol);      // blocky curls
    fringe([[-3, 2], [0.4, 2.4], [3.2, 1.8]]);
  } else if (hairStyle === 'bob' || hairStyle === 'long') {
    hairCap(2.2);
    const len = hairStyle === 'long' ? 11 : 7.5;
    boxPx(-4.05, 0.6, 32 - len, 0.7, 7.4, len, hairCol); // side panels
    boxPx(4.05, 0.6, 32 - len, 0.7, 7.4, len, hairCol);
    hairBack(32 - len, len);
    fringe([[-2.6, 3.2], [1.8, 3.6]]);
  } else if (hairStyle === 'ponytail') {
    hairCap(2.4);
    boxPx(0, -5.2, 21.5, 3, 1.6, 10.5, hairCol);        // tail down the back
    boxPx(0, -4.6, 31.2, 3.4, 2.4, 2.2, trimCol);       // tie
    fringe([[-2.8, 2.6], [2.2, 3]]);
  } else if (hairStyle === 'braid') {
    hairCap(2.4);
    for (let i = 0; i < 4; i++)                          // segmented side braid
      boxPx(-4.7, 2.6, 28.6 - i * 2.6, 1.9, 1.9, 2.7, i % 2 ? mixHex(hairCol, '#FFFFFF', 0.14) : hairCol);
    boxPx(-4.7, 2.6, 17.6, 2.1, 2.1, 1.4, trimCol);
    fringe([[-2.4, 3.4], [2.4, 2.8]]);
  } else if (hairStyle === 'bun') {
    hairCap(2.4);
    boxPx(0, -3.4, 32.2, 4.2, 4.2, 3.4, hairCol);       // topknot cube
    boxPx(0, -3.4, 32.2, 4.5, 4.5, 1, trimCol);
    fringe([[-2.8, 2.8], [2.4, 3.2]]);
  } else { // short / default
    hairCap(2.6);
    boxPx(-4.05, -0.6, 27.4, 0.7, 6.4, 2.2, hairCol);
    boxPx(4.05, -0.6, 27.4, 0.7, 6.4, 2.2, hairCol);
    fringe([[-2.7, 3], [2.3, 3.4]]);
  }

  // ---- Hat overlay, blocky per job (over the hair layer).
  if (hat === 'knit') {
    boxPx(0, 0, 30.2, 8.9, 8.9, 2.4, trimCol);
    boxPx(0, 0, 29.6, 9.3, 9.3, 1.1, mixHex(trimCol, '#000000', 0.18)); // brim
    boxPx(0, 0, 32.6, 3, 3, 2.4, '#F1EBDD');            // pompom cube
  } else if (hat === 'hood' || hat === 'furhood') {
    const hoodCol = hat === 'furhood' ? coat : coatDark;
    boxPx(0, -0.7, 30.4, 9.6, 8.2, 2.6, hoodCol);       // hood top
    boxPx(-4.55, -0.4, 23.6, 1.1, 8.6, 7.4, hoodCol);   // hood sides
    boxPx(4.55, -0.4, 23.6, 1.1, 8.6, 7.4, hoodCol);
    boxPx(0, -4.55, 23.6, 9.6, 1.1, 7.4, hoodCol);      // hood back
    if (hat === 'furhood') {                             // white fur frame
      boxPx(-4.55, 3.9, 23.6, 1.3, 0.8, 7.4, '#FFFFFF');
      boxPx(4.55, 3.9, 23.6, 1.3, 0.8, 7.4, '#FFFFFF');
      boxPx(0, 3.9, 30.2, 9.6, 0.8, 1.4, '#FFFFFF');
    }
  } else if (hat === 'straw' || hat === 'souwester') {
    const hatCol = hat === 'straw' ? '#E3C878' : '#F2B33D';
    boxPx(0, hat === 'souwester' ? -0.8 : 0, 30.3, 13.5, 13.5, 0.8, hatCol); // flat brim
    boxPx(0, 0, 31.1, 8.6, 8.6, 2.6, hatCol);           // crown
    boxPx(0, 0, 31.1, 8.9, 8.9, 1, trimCol);            // band
  } else if (hat === 'scarf') {
    boxPx(0, 0, 29.9, 8.9, 8.9, 2.8, trimCol);
    boxPx(-4.7, -1.5, 22.5, 1.6, 4.5, 8, trimCol);      // scarf tail
    boxPx(4.35, 2.5, 25.6, 0.7, 1.6, 1.6, '#F2B33D');   // earring pixel
  } else if (hat === 'mushroom') {
    boxPx(0, 0, 30.4, 12.5, 12.5, 2.2, '#D94F3D');      // cap slab
    boxPx(0, 0, 32.6, 8.5, 8.5, 1.8, '#C23E2E');
    for (const [lx, ly] of [[-3.4, 3.4], [1.5, 4.6], [4.2, -1], [-1, -4.2], [3.8, 3.8]])
      boxPx(lx, ly, 32.45, 2, 2, 0.5, '#FFFFFF');       // spots
  } else if (hat === 'flatcap') {
    boxPx(0, -0.4, 30.6, 9.2, 9.2, 2, '#6D4A2A');
    boxPx(0, 5.6, 30.2, 7, 3.4, 0.8, '#5A3A20');        // peak
  } else if (hat === 'sailor') {
    boxPx(0, 0, 30.8, 9.2, 9.2, 2.2, '#F4F7F5');
    boxPx(0, 0, 30.2, 9.4, 9.4, 1.1, trimCol);
  } else if (hat === 'headlamp') {
    boxPx(0, 0, 29.9, 8.9, 8.9, 1.7, '#4A4A52');        // band
    boxPx(0, 4.7, 29.7, 3, 1.2, 2.6, '#FFE27A');        // lamp cube
  } else if (hat === 'topknot') {
    boxPx(0, -3.4, 33.6, 7.2, 1, 1, '#F2B33D');         // gold hairpin through the bun
    boxPx(-4.1, -3.4, 33.6, 1.7, 1.7, 1.7, '#D94F3D');  // pin bead
  } else if (hat === 'surveyor') {
    boxPx(0, 0, 30.3, 13, 13, 0.8, '#8A5A33');
    boxPx(0, 0, 31.1, 8.6, 8.6, 3, '#8A5A33');
    boxPx(0, 0, 31.1, 8.9, 8.9, 1.1, '#EF6F53');
  }

  // Job prop in the right hand, oversized x1.45 (GPT NPC pass)
  // so each trade reads at gameplay distance. All 22 NPC props
  // plus the six protagonist props are modelled, none skipped.
  if (prop) {
    const hand = P(24 * sc, (moving ? -swing : 0) * 0.7 * sc);
    const hx = hand[0], hy = hand[1], hz = z + bob * sc;
    const B = (lx, ly, lz, w, d, h, col, yw = yaw) => {
      const q = P(lx * sc, ly * sc);
      scene.box(q[0], q[1], hz + lz * sc, w * sc, d * sc, h * sc, col, yw);
    };
    const S = (lx, ly, lz, r, col, rz = r) => {
      const q = P(lx * sc, ly * sc);
      scene.sphere(q[0], q[1], hz + lz * sc, r * sc, col, 1, rz * sc, 8);
    };
    if (prop === 'shovel') {
      B(26, 0, 10, 6, 6, 50, '#6D4A2A'); B(26, 0, -2, 20, 5, 24, '#8D99A4'); B(26, 3, 2, 14, 2, 16, '#A9B6C0');
    } else if (prop === 'watch' || prop === 'key') {
      B(26, 2, 18, 17, 6, 17, trim || '#D3A34F');
      B(26, 5.5, 21, 12, 2, 12, '#F4EEDC');
      B(26, 2, 35, 4, 4, 12, '#AD8951');
    } else if (prop === 'wrench' || prop === 'hammer') {
      B(27, 0, 18, 6, 6, 38, '#6D4A2A'); B(27, 0, 48, 26, 11, 13, '#8D99A4');
    } else if (prop === 'satchel') {
      B(27, 0, 20, 15, 24, 27, '#7A4A2A'); B(27, 0, 38, 16, 25, 7, '#96603A');
      S(27, 13, 30, 4, '#F2B33D');
    } else if (prop === 'staff') {
      B(27, 0, 0, 6, 6, 104, '#6D4A2A'); S(27, 0, 112, 10, '#7FE3DC');
    } else if (prop === 'rod') {
      const tip = P(62 * sc, 26 * sc);
      const rodBase = P(20 * sc, 0);
      scene.beam([rodBase[0], rodBase[1], hz + 26 * sc], [tip[0], tip[1], hz + 96 * sc], 2.2 * sc, '#6D4A2A');
      scene.beam([tip[0], tip[1], hz + 96 * sc], [tip[0], tip[1], hz + 52 * sc], 0.9 * sc, '#F4F7F5');
      scene.sphere(tip[0], tip[1], hz + 48 * sc, 5 * sc, '#D94F3D');
      B(22, 2, 30, 7, 7, 20, '#6D4A2A');
    } else if (prop === 'lantern') {
      B(27, 0, 34, 4, 4, 14, '#4A3A26');
      B(27, 0, 12, 20, 20, 26, '#FFD97A'); B(27, 0, 38, 23, 23, 5, '#4A3A26');
    } else if (prop === 'bow') {
      for (let i = 0; i < 5; i++) {
        const a = -1.1 + i * 0.55;
        B(30 + Math.sin(a) * 10, 4, 44 + Math.cos(a) * 34, 5, 5, 20, '#6D4A2A', yaw + a * 0.4);
      }
      B(-16, -8, 42, 11, 11, 34, '#8A6238', yaw + 0.4); // quiver
      S(-19, -8, 84, 4, '#E8DCC0');
    } else if (prop === 'basket') {
      const q = P(27 * sc, 0);
      scene.cylinder(q[0], q[1], hz + 6 * sc, 15 * sc, 19 * sc, 22 * sc, '#B07F4C', 8);
      S(22, 0, 32, 8, '#D94F3D', 6); S(32, 0, 33, 7, '#F2A7C3', 5.5);
    } else if (prop === 'pick') {
      B(27, 0, 16, 6, 6, 44, '#6D4A2A');
      B(27, 0, 56, 42, 7, 9, '#8D99A4', yaw + 0.35);
    } else if (prop === 'scroll' || prop === 'ledger') {
      B(27, 2, 24, 15, 9, 34, prop === 'scroll' ? '#F6EAD2' : '#5D4028', yaw + 0.4);
      B(27, 7, 36, 16, 3, 7, '#D94F3D', yaw + 0.4);
    } else if (prop === 'flower') {
      B(26, 0, 16, 4, 4, 36, '#3F7A3A', yaw + 0.3);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        S(30 + Math.cos(a) * 9, Math.sin(a) * 9, 58 + Math.sin(a) * 4, 8, '#E86A9A');
      }
      S(30, 0, 58, 6, '#F6D365');
    } else if (prop === 'bell') {
      const q = P(27 * sc, 0);
      scene.cone(q[0], q[1], hz + 18 * sc, 16 * sc, 30 * sc, '#D8A94E', 8);
      B(27, 0, 14, 30, 30, 6, '#B38C50'); S(27, 0, 8, 6, '#8A6238');
    } else if (prop === 'net') {
      for (let i = 0; i < 4; i++) {
        B(16 + i * 8, 6, 14, 2.5, 2.5, 44, '#EDE8DA');
        B(28, 6, 16 + i * 12, 34, 2.5, 2.5, '#EDE8DA');
      }
      for (const fx of [14, 28, 42]) S(fx, 6, 60, 5, '#D94F3D');
    } else if (prop === 'axe') {
      B(27, 0, 14, 6, 6, 52, '#6D4A2A');
      B(34, 0, 52, 22, 6, 26, '#8D99A4', yaw + 0.25);
    } else if (prop === 'rope') {
      for (const r of [17, 12, 7]) {
        const q = P(27 * sc, 4 * sc);
        scene.cylinder(q[0], q[1], hz + 24 * sc, r * sc, r * sc, 6 * sc, '#C9A86A', 10);
      }
    } else if (prop === 'crystal') {
      const q = P(27 * sc, 0);
      scene.cone(q[0], q[1], hz + 22 * sc, 13 * sc, 42 * sc, '#7FE3DC', 6);
      scene.cone(q[0], q[1], hz + 8 * sc, 10 * sc, 20 * sc, '#4FB8B0', 6);
    } else if (prop === 'scales') {
      B(27, 0, 18, 5, 5, 52, '#8A6238');
      B(27, 0, 66, 58, 5, 5, '#8A6238');
      for (const side of [1, -1]) {
        B(27 + side * 26, 0, 50, 3, 3, 20, '#8A6238');
        const q = P((27 + side * 26) * sc, 0);
        scene.cylinder(q[0], q[1], hz + 42 * sc, 13 * sc, 9 * sc, 7 * sc, '#D8A94E', 8);
      }
    } else if (prop === 'telescope') {
      const t0 = P(14 * sc, 0), t1 = P(48 * sc, 14 * sc), t2 = P(56 * sc, 17 * sc);
      scene.beam([t0[0], t0[1], hz + 38 * sc], [t1[0], t1[1], hz + 54 * sc], 6 * sc, '#8A6238');
      scene.beam([t1[0], t1[1], hz + 54 * sc], [t2[0], t2[1], hz + 58 * sc], 7.5 * sc, '#D8A94E');
      const lens = P(57 * sc, 17 * sc);
      scene.sphere(lens[0], lens[1], hz + 58 * sc, 6 * sc, '#7FE3DC');
    }
    void hx; void hy;
  }
}

function heroLook(state) {
  const ch = selectedCharacter(state);
  return {
    coat: ch.coat, skin: ch.skin, hair: ch.hair, hat: ch.hat,
    trim: ch.trim, hairStyle: ch.hairStyle, prop: ch.prop, backpack: true,
  };
}

function buildBeast(scene, beast, rider, state) {
  const p = state.player;
  const x = rider ? p.x : beast.x, y = rider ? p.y : beast.y;
  const z = heightAt(x, y);
  const yaw = rider && p.moving ? Math.atan2(p.vy, p.vx) : (beast.facing > 0 ? 0 : Math.PI);
  const phase = rider ? p.phase : beast.phase;
  scene.shadow(x, y, z, 34, 0.22);
  const bob = Math.abs(Math.sin(phase)) * 1.4;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const B = 0.7; // overall 0.70 scale
  const P = (lx, ly, lz) => [x + lx * B * c - ly * B * s, y + lx * B * s + ly * B * c, z + lz * B + bob];
  // Lofted body: octagonal sections tapering tail->shoulder, so
  // the silhouette is a beast, not a box. Shoulder top = 35u.
  const loft = (sections, color) => {
    const rings = sections.map(([lx, cz, ry, rz]) => {
      const ring = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        ring.push(P(lx, Math.cos(a) * ry, cz + Math.sin(a) * rz)); // P applies 0.70
      }
      return ring;
    });
    for (let k = 0; k < rings.length - 1; k++) {
      for (let i = 0; i < 8; i++) {
        scene.quad(rings[k][i], rings[k + 1][i],
          rings[k + 1][(i + 1) % 8], rings[k][(i + 1) % 8], color);
      }
    }
    const cap = (ring, flip) => {
      const ctr = ring.reduce((acc, pt) => [acc[0] + pt[0] / 8, acc[1] + pt[1] / 8, acc[2] + pt[2] / 8], [0, 0, 0]);
      for (let i = 0; i < 8; i++) {
        if (flip) scene.tri(ctr, ring[(i + 1) % 8], ring[i], color);
        else scene.tri(ctr, ring[i], ring[(i + 1) % 8], color);
      }
    };
    cap(rings[0], true); cap(rings[rings.length - 1], false);
  };
  loft([[-27, 24, 7.5, 7.5], [-18, 26, 11, 10], [-4, 27, 12, 11],
    [9, 27, 11.5, 10.5], [19, 26, 10, 9]], '#8A6A44');       // body
  loft([[17, 27, 8.5, 8], [27, 31, 7, 6.8], [35, 33, 6.2, 5.8],
    [43, 31.5, 4.8, 4.4], [50, 29.5, 3.6, 3.2]], '#96754E'); // neck+head+muzzle
  for (const [lx, ly] of [[15, 8], [15, -8], [-17, 8], [-17, -8]]) {
    const fwd = Math.sin(phase + (lx > 0 ? 0 : Math.PI)) * 4;
    const pos = P(lx + fwd, ly, 0);
    scene.cylinder(pos[0], pos[1], z, 2.2, 3.1, 14, '#6E5136', 6);
    const hoof = P(lx + fwd + 2, ly, 0);
    scene.box(hoof[0], hoof[1], z, 5.6, 4.2, 2.8, '#4A3826', yaw);
  }
  for (const side of [1, -1]) {
    const ear = P(29, side * 5.5, 37);
    scene.cone(ear[0], ear[1], ear[2], 2.1, 6.3, '#6E5136', 5);
    const horn = P(33, side * 6.5, 35);
    scene.cone(horn[0], horn[1], horn[2], 1.7, 8.4, '#E8DCC2', 5);
    const eye = P(41, side * 5.4, 33.5);
    scene.sphere(eye[0], eye[1], eye[2], 0.95, '#241A12');
  }
  // Segmented tail curving down behind.
  let tx = -27, tz = 27;
  for (let i = 0; i < 3; i++) {
    const pos = P(tx - 5, 0, tz - 4);
    scene.box(pos[0], pos[1], pos[2], 7.7, (4.5 - i) * 0.7, (4.5 - i) * 0.7, '#6E5136', yaw);
    tx -= 9; tz -= 6;
  }
  const tuft = P(tx - 2, 0, tz);
  scene.sphere(tuft[0], tuft[1], tuft[2], 2.8, '#5A4230');
  // Saddle blanket + seat; rider hips rest on it, legs outside.
  scene.box(x, y, z + 23 + bob, 15.4, 17.5, 3.5, '#B3542E', yaw);
  scene.box(x, y, z + 26 + bob, 11.9, 10.5, 2.8, '#7A4A2A', yaw);
  // Full tack: girth strap, pommel + cantle, stirrups, saddle bags,
  // bridle and reins up to the rider's hands.
  scene.box(x, y, z + 8 + bob, 4.6, 19.5, 21, '#5A3A20', yaw);
  const pommel = P(10, 0, 0), cantle = P(-10, 0, 0);
  scene.box(pommel[0], pommel[1], z + 28.5 + bob, 3.5, 9, 5.6, '#96603A', yaw);
  scene.box(cantle[0], cantle[1], z + 28.5 + bob, 3.5, 10, 6.3, '#96603A', yaw);
  for (const side of [1, -1]) {
    const strap = P(1, side * 13.5, 0);
    scene.box(strap[0], strap[1], z + 13 + bob, 2.4, 1.8, 13, '#5A3A20', yaw);
    const iron = P(1, side * 14.5, 0);
    scene.box(iron[0], iron[1], z + 11.5 + bob, 7, 2, 2.4, '#8A94A0', yaw);
    const bag = P(-14, side * 12.5, 0);
    scene.box(bag[0], bag[1], z + 16 + bob, 10.5, 5.6, 11, '#7A4A2A', yaw);
    const bagFlap = P(-14, side * 15.6, 0);
    scene.box(bagFlap[0], bagFlap[1], z + 23.5 + bob, 11, 1.6, 5, '#96603A', yaw);
    scene.beam(P(38, side * 5, 34), P(6, side * 7, 44), 0.85, '#5A3A20');
  }
  const bridle = P(44, 0, 0);
  scene.box(bridle[0], bridle[1], z + 18.5 + bob, 4.2, 10.5, 3.2, '#B3542E', yaw);
  if (rider) {
    buildPerson(scene, x, y, {
      ...heroLook(state),
      phase: p.phase, moving: false, yaw: yaw - Math.PI / 2,
      zOff: 17.5, seated: true,
    });
  }
}

function buildBoat(scene, boat, rider, state) {
  // Salt junk (boat remodel): lofted hull with upswept bow and
  // high transom stern, teal bulwark band over wood strakes,
  // battened lug sail (bamboo battens across a cream fan), stern
  // cabin, rudder + tiller, bow eyes, lanterns, salt cargo.
  // Replaces the flat diamond barge that read as a raft.
  const p = state.player;
  const x = rider ? p.x : boat.x, y = rider ? p.y : boat.y;
  const yaw = rider && p.moving ? Math.atan2(p.vy, p.vx) : (boat.facing > 0 ? 0 : Math.PI);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const B = 0.72;
  // Buoyancy on the Gerstner field (waves.js): heave, pitch and
  // roll sampled at bow/stern/port/starboard, so she climbs swells
  // bow-first and rolls across beam seas; ocean storm grows the
  // field 2.3x and the motion follows. A touch of sail heel on top.
  const buoy = sampleBuoyancy(x, y, yaw, state.time, waveScale(state.weather.storm));
  const z = -6 + buoy.heave;
  const heel = -buoy.roll + (rider && p.moving ? 0.045 : 0);
  const pitch = buoy.pitchSlope;
  const P = (lx, ly, lz) => {
    const ry = ly * Math.cos(heel) - (lz - 16) * Math.sin(heel);
    const rz = 16 + ly * Math.sin(heel) + (lz - 16) * Math.cos(heel) + lx * pitch;
    return [x + lx * B * c - ry * B * s, y + lx * B * s + ry * B * c, z + rz * B];
  };
  scene.shadow(x, y, -6, 58, 0.32); // dark hull reflection

  // ---- Lofted hull: stations stern -> bow --------------------
  // [lx, halfWidth, sheerZ, keelZ]
  const ST = [
    [-74, 19, 46, 20], [-62, 26, 38, 7], [-38, 31, 33, 0],
    [-8, 33, 32, -2], [22, 30, 34, 2], [46, 22, 41, 13],
    [64, 11, 51, 29], [78, 0.5, 60, 50],
  ];
  const ring = (st, side) => {
    const [lx, hw, sheer, keel] = st;
    return [
      P(lx, side * hw, sheer),
      P(lx, side * hw * 0.98, sheer - 10),
      P(lx, side * hw * 0.82, keel + 11),
      P(lx, side * hw * 0.40, keel),
    ];
  };
  const bandCols = ['#14555A', '#8A5A33', '#5D3D22'];
  for (const side of [1, -1]) {
    for (let i = 0; i < ST.length - 1; i++) {
      const r0 = ring(ST[i], side), r1 = ring(ST[i + 1], side);
      for (let bIdx = 0; bIdx < 3; bIdx++) {
        const quadPts = side > 0
          ? [r0[bIdx], r1[bIdx], r1[bIdx + 1], r0[bIdx + 1]]
          : [r1[bIdx], r0[bIdx], r0[bIdx + 1], r1[bIdx + 1]];
        scene.quad(...quadPts, bandCols[bIdx], 0.99, { tex: 'wood' });
      }
      // Gold gunwale rail following the sheer curve.
      scene.beam(r0[0], r1[0], 1.7, '#C9973F');
      // Red waterline stripe between strake bands.
      scene.beam(r0[1], r1[1], 0.9, '#B3402A');
    }
  }
  // Transom stern (painted panel) + keel strip.
  {
    const rL = ring(ST[0], -1), rR = ring(ST[0], 1);
    scene.quad(rL[0], rR[0], rR[3], rL[3], '#175E63', 0.99, { tex: 'wood' });
    scene.beam(P(-74, -17, 44), P(-74, 17, 44), 1.6, '#C9973F');
    scene.beam(P(-74, 0, 22), P(70, 0, 44), 1.4, '#4A3018');
  }
  // Deck: inset plank strip following the sheer, centre hatch.
  for (let i = 0; i < ST.length - 1; i++) {
    const [lx0, hw0, sh0] = ST[i], [lx1, hw1, sh1] = ST[i + 1];
    scene.quad(
      P(lx0, -(hw0 - 3), sh0 - 3), P(lx1, -(hw1 - 3), sh1 - 3),
      P(lx1, hw1 - 3, sh1 - 3), P(lx0, hw0 - 3, sh0 - 3),
      i % 2 ? '#A87C4A' : '#B98A52', 0.99, { tex: 'wood' });
  }
  // Bulwark stanchions amidships.
  for (const side of [1, -1]) {
    for (const lx of [-44, -20, 4, 28]) {
      const hw = 32 - Math.abs(lx + 8) * 0.06;
      scene.beam(P(lx, side * (hw - 1), 31), P(lx, side * (hw - 1), 42), 1.1, '#6D4A2A');
    }
    scene.beam(P(-46, side * 29, 42), P(30, side * 27, 43), 1.2, '#8A6238');
  }
  // Bow eyes (fishing-boat tradition) on both cheeks.
  for (const side of [1, -1]) {
    const eye = P(58, side * 15.5, 44);
    scene.sphere(eye[0], eye[1], eye[2], 4.6, '#F4EFE2', 1, 4.6, 8);
    const pupil = P(60, side * 18.5, 44);
    scene.sphere(pupil[0], pupil[1], pupil[2], 2.1, '#1C2226', 1, 2.1, 7);
  }
  // Rudder blade + tiller into the stern cockpit.
  scene.quad(P(-76, 0, 34), P(-86, 0, 30), P(-88, 0, 6), P(-78, 0, 4),
    '#6D4A2A', 0.99, { tex: 'wood', doubleSided: true });
  scene.beam(P(-78, 0, 36), P(-46, 4, 44), 1.5, '#8A6238');

  // ---- Wake + bow foam (kept from critique pass) ------------
  if (rider) {
    const speedK = Math.min(1, (p.speedNow || 0) / 260);
    for (let i = 0; i < 7; i++) {
      const t = (i + ((state.time * 0.55) % 1)) / 7;
      const lx = -72 - t * 240, half = 18 + t * 76;
      const alpha = (0.95 - t * 0.6) * (0.45 + speedK * 0.55);
      for (const side of [-1, 1]) {
        scene.quad(P(lx + 16, side * (half - 9), 7), P(lx, side * half, 7),
          P(lx - 13, side * (half + 5), 7), P(lx + 3, side * (half - 4), 7),
          '#EAF6F2', alpha, { doubleSided: true, noStroke: true });
      }
      scene.quad(P(lx + 10, -7 + t * 4, 7), P(lx + 10, 7 - t * 4, 7),
        P(lx - 16, 10 + t * 8, 7), P(lx - 16, -10 - t * 8, 7),
        '#DCEEE8', alpha * 0.5, { doubleSided: true, noStroke: true });
    }
    for (const side of [-1, 1]) {
      scene.tri(P(76, 0, 12), P(44, side * 24, 10), P(36, side * 12, 10),
        '#F2FAF6', 0.55 + speedK * 0.3, { doubleSided: true, noStroke: true });
    }
  }

  // ---- Stern cabin with tiled cap + lit window ---------------
  {
    const cab = P(-54, 0, 34);
    scene.box(cab[0], cab[1], cab[2], 30 * B, 34 * B, 17 * B, '#7A5230', yaw, null, 1, { tex: 'wood' });
    const roof = P(-54, 0, 51);
    scene.box(roof[0], roof[1], roof[2], 36 * B, 40 * B, 4.5 * B, '#2E4A4E', yaw, '#3A5E63', 1, { tex: 'roof' });
    scene.beam(P(-70, 0, 58), P(-38, 0, 58), 1.6, '#C9973F');
    for (const side of [1, -1]) {
      scene.quad(P(-62, side * 17.4, 46), P(-46, side * 17.4, 46),
        P(-46, side * 17.4, 38), P(-62, side * 17.4, 38),
        '#FFD98A', 0.95, { doubleSided: true, glow: true, noStroke: true });
    }
  }
  // Cargo: salt sacks fore, crates + barrel amidships.
  for (const [sx, sy, sz, sr] of [[34, -11, 38, 10], [34, 10, 38, 9.5], [22, 0, 38, 10], [28, 0, 49, 8.5]]) {
    const sp = P(sx, sy, sz);
    scene.sphere(sp[0], sp[1], sp[2], sr * 0.7, '#EFE6D2', 1, sr * 0.48, 8, 'salt');
    const neck = P(sx, sy, sz + sr * 0.95);
    scene.cone(neck[0], neck[1], neck[2], sr * 0.24, sr * 0.5, '#D8C8A8', 6);
  }
  for (const [cx2, cy2, cz2, cs] of [[-16, -14, 30, 15], [-16, 13, 30, 14], [-2, -15, 30, 13]]) {
    const cp = P(cx2, cy2, cz2);
    scene.box(cp[0], cp[1], cp[2], cs * B, cs * B, cs * B, '#96683C', yaw, '#A87C4A', 1, { tex: 'wood' });
    scene.beam(P(cx2 - cs / 2, cy2 + cs / 2 + 0.4, cz2 + 1), P(cx2 + cs / 2, cy2 + cs / 2 + 0.4, cz2 + cs - 1), 0.8, '#6D4A2A');
  }
  {
    const barrel = P(2, 15, 30);
    scene.cylinder(barrel[0], barrel[1], barrel[2], 6.5, 6.5, 14, '#8A6238', 8, true, 1, 'wood');
    const coil = P(46, 0, 44);
    scene.cylinder(coil[0], coil[1], coil[2], 7, 5.5, 3.5, '#C2A36B', 9, true, 1);
  }

  // ---- Mast, battened lug sail, jib, rigging -----------------
  const mastBase = P(8, 0, 30), mastTop = P(3, 0, 142);
  scene.beam(mastBase, mastTop, 2.4, '#5D3D22');
  scene.sphere(mastTop[0], mastTop[1], mastTop[2] + 3, 3.2, '#C9973F', 1, 3.2, 7);
  // Lug sail fan aft of the mast; bamboo battens stiffen it.
  const tack = [12, 5, 46], throat = [0, 5, 136], clew = [-64, 13, 52], peak = [-60, 11, 122];
  const sailPt = (u, v) => {
    const bot = [tack[0] + (clew[0] - tack[0]) * u, tack[1] + (clew[1] - tack[1]) * u, tack[2] + (clew[2] - tack[2]) * u];
    const top = [throat[0] + (peak[0] - throat[0]) * u, throat[1] + (peak[1] - throat[1]) * u, throat[2] + (peak[2] - throat[2]) * u];
    const belly = 9 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
      * (0.9 + Math.sin(state.time * 1.9 + v * 2.4) * 0.12);
    return P(bot[0] + (top[0] - bot[0]) * v,
      bot[1] + (top[1] - bot[1]) * v + belly,
      bot[2] + (top[2] - bot[2]) * v);
  };
  const ROWS = 6, COLS = 5;
  for (let rIdx = 0; rIdx < ROWS; rIdx++) {
    for (let cIdx = 0; cIdx < COLS; cIdx++) {
      const u0 = cIdx / COLS, u1 = (cIdx + 1) / COLS;
      const v0 = rIdx / ROWS, v1 = (rIdx + 1) / ROWS;
      scene.quad(sailPt(u0, v0), sailPt(u1, v0), sailPt(u1, v1), sailPt(u0, v1),
        (rIdx + cIdx) % 2 ? '#F3E7C9' : '#FFF8E6', 0.99, { doubleSided: true });
    }
  }
  for (let rIdx = 0; rIdx <= ROWS; rIdx++) {
    const v = rIdx / ROWS;
    let prev = sailPt(0, v);
    for (let cIdx = 1; cIdx <= COLS; cIdx++) {
      const pt = sailPt(cIdx / COLS, v);
      scene.beam(prev, pt, rIdx === 0 || rIdx === ROWS ? 1.5 : 1.05, '#B98A4E');
      prev = pt;
    }
  }
  scene.beam(sailPt(0, 0), sailPt(0, 1), 1.3, '#8A6238'); // luff spar
  // Fore jib: small cream triangle bow -> masthead, bellied.
  {
    const jibTop = [3, 2, 134], jibBow = [70, 2, 56], jibFoot = [14, 6, 44];
    const jibPt = (u, v) => {
      const a = [jibFoot[0] + (jibBow[0] - jibFoot[0]) * u, 4, jibFoot[2] + (jibBow[2] - jibFoot[2]) * u];
      const belly = 6 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      return P(a[0] + (jibTop[0] - a[0]) * v, a[1] + belly, a[2] + (jibTop[2] - a[2]) * v);
    };
    for (let rIdx = 0; rIdx < 4; rIdx++) {
      for (let cIdx = 0; cIdx < 4; cIdx++) {
        scene.quad(jibPt(cIdx / 4, rIdx / 4), jibPt((cIdx + 1) / 4, rIdx / 4),
          jibPt((cIdx + 1) / 4, (rIdx + 1) / 4), jibPt(cIdx / 4, (rIdx + 1) / 4),
          (rIdx + cIdx) % 2 ? '#FFF6E2' : '#F0E4C6', 0.99, { doubleSided: true });
      }
    }
  }
  // Rigging + sheet to the tiller hand.
  scene.beam(mastTop, P(76, 0, 58), 0.65, '#3A2E22');
  scene.beam(mastTop, P(-72, 0, 52), 0.65, '#3A2E22');
  scene.beam(mastTop, P(8, 26, 36), 0.6, '#3A2E22');
  scene.beam(mastTop, P(8, -26, 36), 0.6, '#3A2E22');
  scene.beam(sailPt(1, 0.06), P(-40, 8, 44), 0.7, '#3A2E22');
  // Lanterns: stern post (lit) + bow post.
  scene.beam(P(-72, 0, 46), P(-74, 0, 66), 1.2, '#5D3D22');
  {
    const lamp = P(-74, 0, 70);
    scene.sphere(lamp[0], lamp[1], lamp[2], 4.4, '#FFC46B', 1, 5.2, 8, null, true);
    const bowLamp = P(72, 0, 64);
    scene.sphere(bowLamp[0], bowLamp[1], bowLamp[2], 3.2, '#FFD98A', 1, 3.8, 7, null, true);
  }
  if (rider) {
    const helm = P(-34, 10, 0);
    buildPerson(scene, helm[0], helm[1], {
      ...heroLook(state),
      phase: p.phase, moving: false, yaw: yaw - Math.PI / 2, zOff: 30,
    });
  }
}

function buildAnimal(scene, animal) {
  const z = heightAt(animal.x, animal.y);
  const yaw = animal.facing > 0 ? 0 : Math.PI;
  if (animal.kind === 'gull') {
    // Wings span across the body (audit: both wings swept back
    // into a white diamond that read as a floating rock).
    const flap = Math.sin(animal.phase * 2) * 7;
    const gz = z + 62 + Math.sin(animal.phase) * 6;
    const dir = animal.facing > 0 ? 1 : -1;
    for (const side of [-1, 1]) {
      scene.tri([animal.x + 4 * dir, animal.y, gz],
        [animal.x - 6 * dir, animal.y + side * 24, gz + flap],
        [animal.x - 9 * dir, animal.y + side * 3, gz],
        side < 0 ? '#F4F7F5' : '#E2EAE8', 1, { doubleSided: true });
    }
    scene.sphere(animal.x, animal.y, gz, 6.5, '#FFFFFF', 1, 3.4, 8);
    scene.sphere(animal.x + 8 * dir, animal.y, gz + 1.5, 3.4, '#FFFFFF', 1, 3, 7);
    scene.cone(animal.x + 12 * dir, animal.y, gz - 1, 1.6, 5, '#F2B33D', 5);
    return;
  }
  const colors = { deer: '#A87C50', goat: '#D8D2C4', sheep: '#F1EBDD', fox: '#D97B2F' };
  const col = colors[animal.kind] || '#A87C50';
  const dir = Math.cos(yaw);
  for (const [lx, ly] of [[9, 5], [9, -5], [-9, 5], [-9, -5]]) {
    scene.cylinder(animal.x + lx * 0.7 * dir, animal.y + ly * 0.7, z, 1.4, 1.8, 10.5, '#6E5136', 5);
  }
  scene.sphere(animal.x, animal.y, z + 14, 10.5, col, 1, 6.3);
  scene.sphere(animal.x + 13 * dir, animal.y, z + 19, 5.3, col, 1, 4.6);
  if (animal.kind === 'deer') {
    scene.cone(animal.x + 13 * dir, animal.y - 3.5, z + 22, 1.5, 10.5, '#8A6238', 4);
    scene.cone(animal.x + 13 * dir, animal.y + 3.5, z + 22, 1.5, 10.5, '#8A6238', 4);
  }
  if (animal.kind === 'fox') scene.box(animal.x - 14 * dir, animal.y, z + 13, 11, 5, 5, '#E88F3D', yaw);
}

function drawSky(ctx, state, proj) {
  const day = daylight(state.dayT);
  const dusk = clamp(1 - Math.abs(day - 0.45) * 2.6, 0, 1);
  const lighting = lightingAt(state.dayT);
  const top = lighting.skyTop, mid = lighting.skyMid, low = lighting.skyLow;
  const horizonY = proj.pose.horizonY != null ? proj.pose.horizonY : VIEW_H * 0.278;
  const grad = ctx.createLinearGradient(0, 0, 0, horizonY + VIEW_H * 0.34);
  grad.addColorStop(0, top); grad.addColorStop(0.62, mid); grad.addColorStop(1, low);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sunYaw = -2.25 + state.dayT * 1.1;
  let rel = sunYaw - proj.pose.yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.15) {
    const sx = VIEW_W / 2 + Math.tan(rel) * proj.focal;
    const sy = horizonY + VIEW_H * (0.18 - day * 0.3);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 150);
    glow.addColorStop(0, day > 0.3 ? 'rgba(255,214,140,0.95)' : 'rgba(220,230,255,0.8)');
    glow.addColorStop(0.25, day > 0.3 ? 'rgba(255,170,90,0.45)' : 'rgba(160,180,230,0.25)');
    glow.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = glow; ctx.fillRect(sx - 160, sy - 160, 320, 320);
    ctx.fillStyle = day > 0.3 ? '#FFE3A3' : '#E8EEFA';
    ctx.beginPath(); ctx.arc(sx, sy, day > 0.3 ? 30 : 20, 0, 6.29); ctx.fill();
  }
  if (day < 0.35) {
    ctx.fillStyle = `rgba(240,246,255,${0.75 - day})`;
    for (let i = 0; i < 90; i++) {
      ctx.fillRect(hash2(i, 3, 71) * VIEW_W, hash2(i, 9, 73) * Math.max(60, horizonY), 2, 2);
    }
  }
  ctx.fillStyle = day > 0.35 ? 'rgba(255,250,240,0.75)' : 'rgba(90,104,140,0.5)';
  for (const cloud of state.clouds) {
    const c = proj.toCam(cloud.x, cloud.y, 520);
    if (c[2] < 200 || c[2] > 6400) continue;
    const [sx, sy] = proj.toScreen(c);
    const w = (240 * cloud.s / c[2]) * proj.focal;
    if (sx < -w || sx > VIEW_W + w || sy < -60 || sy > horizonY + 90) continue;
    ctx.beginPath();
    ctx.ellipse(sx, sy, w * 0.5, w * 0.13, 0, 0, 6.29);
    ctx.ellipse(sx - w * 0.28, sy + w * 0.04, w * 0.3, w * 0.1, 0, 0, 6.29);
    ctx.ellipse(sx + w * 0.3, sy + w * 0.03, w * 0.32, w * 0.11, 0, 0, 6.29);
    ctx.fill();
  }
  // Far ridge silhouettes: two seeded mountain layers parallaxing
  // with yaw, tinted toward the fog colour so the continent feels
  // ringed by country far beyond the walkable shore.
  for (const [par, amp, base, alpha] of [[0.10, 40, 6, 0.30], [0.22, 64, 14, 0.42]]) {
    const ridgeGrad = ctx.createLinearGradient(0, horizonY - amp, 0, horizonY + base + 30);
    ridgeGrad.addColorStop(0, `rgba(${lighting.fog[0]},${lighting.fog[1]},${lighting.fog[2]},${alpha})`);
    ridgeGrad.addColorStop(1, `rgba(${lighting.fog[0]},${lighting.fog[1]},${lighting.fog[2]},0)`);
    ctx.fillStyle = ridgeGrad;
    ctx.beginPath();
    ctx.moveTo(-40, horizonY + base + 30);
    const off = proj.pose.yaw * 900 * par;
    for (let sx = -40; sx <= VIEW_W + 40; sx += 46) {
      const n = hash2(Math.floor((sx + off) / 46), par * 100, 57);
      const n2 = hash2(Math.floor((sx + off) / 138), par * 100, 59);
      const peak = horizonY + base - amp * (0.35 + n2 * 0.85) - n * 12;
      ctx.lineTo(sx, peak);
    }
    ctx.lineTo(VIEW_W + 40, horizonY + base + 30);
    ctx.closePath(); ctx.fill();
  }
}

function projectPoint(proj, x, y, z) {
  const c = proj.toCam(x, y, z);
  if (c[2] < 12) return null;
  const [sx, sy] = proj.toScreen(c);
  return { sx, sy, depth: c[2] };
}

function drawBeamsAndRoute(ctx, state, proj) {
  const lit = TOWERS.filter((t) => state.quest.litTowers.has(t.id));
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < lit.length; i++) {
    for (let j = i + 1; j < lit.length; j++) {
      const a = lit[i], b = lit[j];
      ctx.strokeStyle = 'rgba(255,205,110,0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= 24; s++) {
        const t = s / 24;
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
        const z = heightAt(a.x, a.y) + TOWER_M * M + Math.sin(t * Math.PI) * 200;
        const pt = projectPoint(proj, x, y, z);
        if (!pt) { started = false; continue; }
        if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; } else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();
    }
  }
  if (state.quest.sixthLit) {
    // Six towers answering: arcs from every town tower converge on
    // the Fairy Isle pagoda crown.
    for (const a of lit) {
      ctx.strokeStyle = 'rgba(255,217,138,0.65)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      let started = false;
      for (let s2 = 0; s2 <= 32; s2++) {
        const t = s2 / 32;
        const x = a.x + (430 - a.x) * t, y = a.y + (620 - a.y) * t;
        const z = heightAt(a.x, a.y) + TOWER_M * M
          + (heightAt(430, 620) + 320 - (heightAt(a.x, a.y) + TOWER_M * M)) * t
          + Math.sin(t * Math.PI) * 260;
        const pt = projectPoint(proj, x, y, z);
        if (!pt) { started = false; continue; }
        if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; } else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();
    }
  }
  const obj = currentObjective(state);
  if (obj.kind !== 'done' && state.screen === 'play') {
    const p = state.player;
    ctx.strokeStyle = 'rgba(242,179,61,0.85)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([12, 11]);
    ctx.lineDashOffset = -state.time * 40;
    ctx.beginPath();
    let started = false;
    for (let s = 0; s <= 30; s++) {
      const t = s / 30;
      const x = p.x + (obj.x - p.x) * t, y = p.y + (obj.y - p.y) * t;
      const pt = projectPoint(proj, x, y, heightAt(x, y) + 14);
      if (!pt) { started = false; continue; }
      if (!started) { ctx.moveTo(pt.sx, pt.sy); started = true; } else ctx.lineTo(pt.sx, pt.sy);
    }
    ctx.stroke(); ctx.setLineDash([]);
    const marker = projectPoint(proj, obj.x, obj.y, heightAt(obj.x, obj.y) + 74 + Math.sin(state.time * 3) * 6);
    if (marker && marker.depth < 3600) {
      ctx.fillStyle = '#F2B33D';
      ctx.beginPath();
      ctx.moveTo(marker.sx, marker.sy + 22);
      ctx.lineTo(marker.sx + 13, marker.sy - 8);
      ctx.lineTo(marker.sx - 13, marker.sy - 8);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

function drawLabels3d(ctx, state, proj) {
  const p = state.player;
  const items = [];
  for (const npc of state.world.npcs) {
    const d = dist(p.x, p.y, npc.x, npc.y);
    if (d < 620) items.push({ x: npc.x, y: npc.y, z: heightAt(npc.x, npc.y) + 42, text: npc.name, d });
  }
  for (const town of TOWNS) {
    const d = dist(p.x, p.y, town.x, town.y);
    if (d < 1500) items.push({ x: town.x, y: town.y, z: heightAt(town.x, town.y) + 108, text: town.name, d });
  }
  for (const tower of TOWERS) {
    const d = dist(p.x, p.y, tower.x, tower.y);
    if (d < 2400) items.push({ x: tower.x, y: tower.y, z: heightAt(tower.x, tower.y) + TOWER_M * M + 30, text: tower.short, d });
  }
  items.sort((a, b) => a.d - b.d);
  const placed = [];
  for (const it of items) {
    const pt = projectPoint(proj, it.x, it.y, it.z);
    if (!pt || pt.depth < 90 || pt.sx < -80 || pt.sx > VIEW_W + 80 || pt.sy < 0 || pt.sy > VIEW_H) continue;
    if (placed.some(([px, py]) => Math.abs(px - pt.sx) < 58 && Math.abs(py - pt.sy) < 20)) continue;
    placed.push([pt.sx, pt.sy]);
    drawLabel(ctx, pt.sx, pt.sy, it.text, '#D1A45F', clamp(260 / pt.depth, 0.5, 0.9), 0);
  }
}

function drawWeather3d(ctx, state) {
  const kind = state.weather.kind;
  const colors = {
    rain: 'rgba(190,220,245,0.75)', storm: 'rgba(170,215,250,0.9)', snow: 'rgba(255,255,255,0.9)',
    petals: 'rgba(246,200,214,0.85)', sand: 'rgba(240,200,140,0.8)',
    salt: 'rgba(255,252,240,0.8)', spores: 'rgba(170,230,190,0.7)', motes: 'rgba(255,230,170,0.65)',
  };
  ctx.save();
  ctx.fillStyle = colors[kind] || colors.motes;
  ctx.strokeStyle = colors[kind] || colors.motes;
  const drops = (kind === 'snow' || kind === 'storm') ? state.weather.drops : state.weather.drops.slice(0, 90);
  for (const drop of drops) {
    const speed = (kind === 'rain' || kind === 'storm') ? 620 : kind === 'snow' ? 64 : 90;
    const swayX = kind === 'snow' ? Math.sin(state.time * 1.4 + drop.x * 40) * 22 * drop.s : 0;
    const x = ((drop.x * VIEW_W + state.time * (kind === 'storm' ? -330 : kind === 'rain' ? -140 : 26) * drop.s + swayX) % VIEW_W + VIEW_W) % VIEW_W;
    const y = ((drop.y * VIEW_H + state.time * speed * drop.s) % VIEW_H + VIEW_H) % VIEW_H;
    if (kind === 'rain' || kind === 'storm') {
      ctx.lineWidth = kind === 'storm' ? 2.1 : 1.6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (kind === 'storm' ? 14 : 5), y + 17); ctx.stroke();
    } else if (kind === 'snow') {
      ctx.globalAlpha = 0.45 + drop.s * 0.55;
      ctx.beginPath(); ctx.arc(x, y, 1.2 + drop.s * 2.6, 0, 6.29); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(x, y, 2.1, 0, 6.29); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Volumetric atmosphere over the sorted world, under the HUD:
// dawn/dusk god-ray bands fanning from the sun's azimuth, a fog-
// glow band hugging the horizon, drifting ground mist, the squall
// front darkening the sky as it nears (and lightning inside it),
// and a soft photographic vignette.
function drawAtmosphere(ctx, state, proj, scene) {
  const horizonY = proj.pose.horizonY != null ? proj.pose.horizonY : VIEW_H * 0.278;
  const day = scene.day, dusk = scene.dusk;
  ctx.save();
  // God rays at dawn/dusk.
  if (dusk > 0.12) {
    const sunYaw = -2.25 + state.dayT * 1.1;
    let rel = sunYaw - proj.pose.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const ox = VIEW_W / 2 + clamp(rel, -1.5, 1.5) * 560;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const ang = clamp(rel, -1, 1) * 0.5 + (i - 2) * 0.16
        + Math.sin(state.time * 0.07 + i * 2.3) * 0.012;
      const wdt = 64 + (i % 3) * 44;
      ctx.save();
      ctx.translate(ox, -90);
      ctx.rotate(ang);
      const grad = ctx.createLinearGradient(-wdt / 2, 0, wdt / 2, 0);
      const peak = 0.07 * dusk * (i % 2 ? 0.65 : 1);
      grad.addColorStop(0, 'rgba(255,190,110,0)');
      grad.addColorStop(0.5, `rgba(255,190,110,${peak})`);
      grad.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-wdt / 2, 0, wdt, VIEW_H + 260);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  // Fog glow: the horizon breathes light, strongest at dusk.
  const fog = scene.fogRgb;
  const band = ctx.createLinearGradient(0, horizonY - 90, 0, horizonY + 190);
  band.addColorStop(0, `rgba(${fog[0]},${fog[1]},${fog[2]},0)`);
  band.addColorStop(0.42, `rgba(${fog[0]},${fog[1]},${fog[2]},${0.16 + dusk * 0.17})`);
  band.addColorStop(1, `rgba(${fog[0]},${fog[1]},${fog[2]},0)`);
  ctx.fillStyle = band;
  ctx.fillRect(0, horizonY - 90, VIEW_W, 280);
  // Drifting ground mist sheets.
  for (let i = 0; i < 7; i++) {
    const mx = ((hash2(i, 7, 211) * (VIEW_W + 520) + state.time * (7 + i * 2.2)) % (VIEW_W + 520)) - 260;
    const my = horizonY + 46 + hash2(i, 11, 223) * 230;
    const mw = 190 + hash2(i, 13, 227) * 240;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, mw);
    mg.addColorStop(0, `rgba(245,248,250,${0.05 + dusk * 0.045})`);
    mg.addColorStop(1, 'rgba(245,248,250,0)');
    ctx.fillStyle = mg;
    ctx.save();
    ctx.translate(mx, my); ctx.scale(1, 0.24); ctx.translate(-mx, -my);
    ctx.beginPath(); ctx.arc(mx, my, mw, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  // Squall light: the front bruises the sky before it hits; inside
  // the squall the world goes slate and lightning strobes.
  const cycle = state.time % 95;
  const squall = cycle > 77;
  const remain = squall ? 95 - cycle : 77 - cycle;
  if (squall || remain < 30) {
    const k = squall ? 1 : 1 - remain / 30;
    const sg = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.72);
    sg.addColorStop(0, `rgba(38,48,72,${0.30 * k})`);
    sg.addColorStop(0.55, `rgba(48,58,84,${0.13 * k})`);
    sg.addColorStop(1, 'rgba(48,58,84,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H * 0.72);
    if (squall) {
      const slot = Math.floor(state.time / 6.3);
      const frac = (state.time / 6.3) - slot;
      if (hash2(slot, 3, 239) > 0.3 && frac < 0.05) {
        const flash = (1 - frac / 0.05) * 0.20;
        ctx.fillStyle = `rgba(210,226,255,${flash})`;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        const lg = ctx.createRadialGradient(VIEW_W * (0.25 + hash2(slot, 5, 241) * 0.5),
          horizonY - 60, 10, VIEW_W / 2, horizonY, 720);
        lg.addColorStop(0, `rgba(230,240,255,${flash * 0.9})`);
        lg.addColorStop(1, 'rgba(230,240,255,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      }
    }
  }
  // Vignette.
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H * 0.46, VIEW_H * 0.42,
    VIEW_W / 2, VIEW_H * 0.52, VIEW_H * 0.98);
  vg.addColorStop(0, 'rgba(8,18,20,0)');
  vg.addColorStop(1, `rgba(8,18,20,${0.15 + (1 - day) * 0.08})`);
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();
}


export function renderScene(ctx, state) {
  const pose = cameraPose(state);
  const proj = makeProjector(pose);
  const scene = new Scene(state, proj);
  const p = state.player;
  const focusX = state.screen === 'title' && state.camera.focusX != null ? state.camera.focusX : p.x;
  const focusY = state.screen === 'title' && state.camera.focusY != null ? state.camera.focusY : p.y;
  const near = (x, y, r) => dist(focusX, focusY, x, y) < r;

  drawSky(ctx, state, proj);
  buildTerrain(scene, state);
  buildRoadsAndTowns(scene, state);

  for (const m of state.world.mountains) {
    if (!near(m.x, m.y, 4600)) continue;
    // Opening cinematic: no mountain face filling the frame edge.
    if (state.screen === 'title' && (dist(pose.cx, pose.cy, m.x, m.y) < 1150 || dist(focusX, focusY, m.x, m.y) < 1700)) continue;
    const z = heightAt(m.x, m.y);
    scene.cone(m.x, m.y, z - 16, m.s * 2.6, m.s * 3.4, m.snow ? '#8A9AAD' : '#6E7E72', 7, m.x * 0.01, 1);
    if (m.snow) scene.cone(m.x, m.y, z + m.s * 2.2, m.s * 1.05, m.s * 1.25, '#F4FAFE', 7, m.x * 0.01, 1);
  }
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lake') continue;
    // Opening cinematic: a peak landmark must not swallow the tower.
    if (state.screen === 'title' && dist(focusX, focusY, lm.x, lm.y) < 900) continue;
    if (near(lm.x, lm.y, lm.kind === 'peak' ? 4200 : 2400)) buildLandmark(scene, lm, state.time, !!state.quest.sixthLit);
  }
  for (const tower of TOWERS) {
    if (near(tower.x, tower.y, 4200)) buildTower(scene, tower, state.quest.litTowers.has(tower.id), state.time);
  }
  if (near(1040 + MAINLAND_DX, 3050, 2100)) buildSaltPans(scene, state);
  if (near(740 + MAINLAND_DX, 2660, 2100)) buildHarbour(scene, state);
  buildSeaRouteBuoys(scene, state);
  buildReefs(scene, state);
  buildRoadObstacles(scene, state);
  for (const house of state.world.houses) {
    if (state.screen === 'title' && dist(pose.cx, pose.cy, house.x, house.y) < 300) continue;
    if (near(house.x, house.y, 1650)) buildHouse(scene, house);
  }
  buildTownProps(scene, state);
  for (const tree of state.world.trees) {
    if (tree.x > 700 + MAINLAND_DX && tree.x < 1030 + MAINLAND_DX && tree.y > 2520 && tree.y < 3020) continue; // salt pans stay clear
    if (state.screen === 'title' && dist(pose.cx, pose.cy, tree.x, tree.y) < 240) continue;
    if (near(tree.x, tree.y, 1280)) buildTree(scene, tree, state.time);
  }
  for (const rock of state.world.rocks) {
    if (!near(rock.x, rock.y, 1180)) continue;
    if (dist(pose.cx, pose.cy, rock.x, rock.y) < 88) continue; // no boulder filling the sky
    const rz = heightAt(rock.x, rock.y);
    if (near(rock.x, rock.y, 760)) scene.shadow(rock.x, rock.y, rz, 13 * rock.s, 0.15);
    // Boulder mound with its base at ground level: no below-ground
    // half for the painter sort to leak over sea/cliff silhouettes
    // as a floating diamond (audit).
    const ra = occluderAlpha(scene, rock.x, rock.y, 44, 0.12);
    scene.cone(rock.x, rock.y, rz - 2, 12.5 * rock.s, 9.5 * rock.s, rock.snow ? '#C9D6DE' : '#8A8D90', 7, rock.seed * 6.28, ra, rock.snow ? 'snow' : 'stone', 70);
    scene.cone(rock.x + 7 * rock.s, rock.y + 3 * rock.s, rz - 2, 7.5 * rock.s, 6.5 * rock.s, rock.snow ? '#B9CBD8' : '#7C7F83', 6, rock.seed * 9.1, ra, rock.snow ? 'snow' : 'stone', 70);
  }
  for (const crystal of state.world.crystals) {
    if (crystal.taken || !near(crystal.x, crystal.y, 1180)) continue;
    const z = heightAt(crystal.x, crystal.y);
    const bob = Math.sin(state.time * 2.2 + crystal.seed * 8) * 5;
    scene.cone(crystal.x, crystal.y, z + 4 + bob, 7.7, 28, '#9ADBE8', 6, crystal.seed * 3, 1, 'salt');
    scene.cone(crystal.x + 9, crystal.y + 5, z + 4 + bob, 4.9, 19, '#B8EAF4', 6, crystal.seed * 5, 1, 'salt');
    scene.sphere(crystal.x, crystal.y, z + 36 + bob, 3.5, '#E6FAFF');
    if (near(crystal.x, crystal.y, 700)) scene.glowDisc(crystal.x, crystal.y, z, 30, '#7FE3DC', 0.14);
  }
  for (const lamp of state.world.lamps) {
    if (!near(lamp.x, lamp.y, 1180)) continue;
    if (dist(pose.cx, pose.cy, lamp.x, lamp.y) < 92) continue;
    const z = heightAt(lamp.x, lamp.y);
    const la = occluderAlpha(scene, lamp.x, lamp.y, 72, 0.15);
    scene.cylinder(lamp.x, lamp.y, z, 1.8, 1.5, 46, '#3A3428', 5, true, la);
    scene.sphere(lamp.x, lamp.y, z + 51, 5.3, scene.day < 0.55 ? '#FFD98A' : '#E8DCC2', la);
    if (scene.day < 0.62 && near(lamp.x, lamp.y, 760)) {
      scene.sphere(lamp.x, lamp.y, z + 51, 11, '#FFD98A', 0.22 * la, 11, 8, null, true);
      scene.glowDisc(lamp.x, lamp.y, z, 44, '#FFC978', 0.13 * la);
    }
  }
  for (const sign of state.world.signs) {
    if (!near(sign.x, sign.y, 1200)) continue;
    if (dist(pose.cx, pose.cy, sign.x, sign.y) < 118) continue;
    const z = heightAt(sign.x, sign.y);
    const sa = occluderAlpha(scene, sign.x, sign.y, 95, 0.12);
    scene.box(sign.x, sign.y, z, 4.2, 4.2, 28, '#6D4A2A', 0, null, sa);
    scene.box(sign.x, sign.y, z + 23, 32, 4.2, 16, '#A87C4A', hash2(sign.x, sign.y, 3) * 1.2, null, sa, { tex: 'wood' });
  }
  for (const deco of state.world.decor) {
    if (!near(deco.x, deco.y, 820)) continue;
    if (dist(pose.cx, pose.cy, deco.x, deco.y) < 60) continue;
    if (Math.abs(deco.x - 1300) < 122 && Math.abs(deco.y - 1400) < 335) continue; // forest main street clear
    const pb = paintBiomeAt(deco.x, deco.y);
    if (pb === 'forest' && deco.seed < 0.42) {
      buildShrub(scene, deco.x, deco.y, deco.seed, state.time);
    } else if (pb === 'meadow' && deco.seed < 0.30) {
      buildFlowerCluster(scene, deco.x, deco.y, deco.seed, state.time, 5, 1);
    } else if (pb === 'grass' && deco.seed < 0.07) {
      buildGrassTuft(scene, deco.x, deco.y, deco.seed, state.time);
    }
  }
  for (const animal of state.world.animals) {
    if (near(animal.x, animal.y, 1080) && dist(pose.cx, pose.cy, animal.x, animal.y) > 96) buildAnimal(scene, animal);
  }
  for (const npc of state.world.npcs) {
    if (!near(npc.x, npc.y, 1080)) continue;
    if (dist(pose.cx, pose.cy, npc.x, npc.y) < 64) continue;
    if (near(npc.x, npc.y, 700)) scene.shadow(npc.x, npc.y, heightAt(npc.x, npc.y), 13, 0.20);
    buildPerson(scene, npc.x, npc.y, {
      coat: npc.color, skin: npc.look.skin, hair: npc.look.hair,
      hat: npc.look.hat, trim: npc.look.trim, scale: npc.look.build,
      hairStyle: npc.look.hairStyle, prop: npc.look.prop, look: npc.look,
      phase: npc.phase, moving: npc.moving, yaw: npc.facing > 0 ? -Math.PI / 2 : Math.PI / 2,
    });
  }
  if (state.screen !== 'title' && p.mode !== 'beast' && near(state.vehicles.beast.x, state.vehicles.beast.y, 1600)) {
    buildBeast(scene, state.vehicles.beast, false, state);
  }
  if (state.screen !== 'title' && p.mode !== 'boat' && near(state.vehicles.boat.x, state.vehicles.boat.y, 1600)) {
    buildBoat(scene, state.vehicles.boat, false, state);
  }
  const hb = state.vehicles.harbourBoat;
  if (state.screen !== 'title' && hb && hb !== state.vehicles.boat && near(hb.x, hb.y, 1600)) {
    buildBoat(scene, hb, false, state);
  }
  if (state.screen === 'title') {
    // Opening cinematic: no surveyor in frame, just the isle.
  } else if (p.mode === 'beast') buildBeast(scene, state.vehicles.beast, true, state);
  else if (p.mode === 'boat') buildBoat(scene, state.vehicles.boat, true, state);
  else {
    const yaw = (p.moving ? Math.atan2(p.vy, p.vx) : pose.yaw) - Math.PI / 2;
    scene.shadow(p.x, p.y, heightAt(p.x, p.y), 14, 0.22);
    buildPerson(scene, p.x, p.y, {
      ...heroLook(state),
      phase: p.phase, moving: p.moving, yaw,
    });
    const z = heightAt(p.x, p.y);
    scene.cylinder(p.x + 9, p.y, z, 1.3, 1, 35, '#6D4A2A', 5);
    scene.sphere(p.x + 9, p.y, z + 38, 3.2, '#FFD98A');
  }

  scene.draw(ctx);
  if (!state.mapOpen) drawAtmosphere(ctx, state, proj, scene);
  // Title and dialogue hide every HUD overlay, world labels and
  // route line included — only the scene and the story remain.
  if (state.screen !== 'title' && !state.quest.dialogue) {
    drawBeamsAndRoute(ctx, state, proj);
    drawLabels3d(ctx, state, proj);
  }
  drawWeather3d(ctx, state);

  const day = daylight(state.dayT);
  if (day < 0.62) {
    ctx.fillStyle = `rgba(24,32,66,${(0.62 - day) * 0.42})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawHud(ctx, state, VIEW_W, VIEW_H);
}
