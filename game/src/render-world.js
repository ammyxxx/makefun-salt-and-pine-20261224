// SALT & PINE in true 3D: a hand-written low-poly renderer.
// Real geometry, perspective projection, painter depth sort and
// per-face sun lighting — no engine, no external assets, and the
// exact same code path in the browser and in Node screenshots.
// World x/y from world-gen become ground-plane x/z; height is a
// visual heightfield flattened under roads, towns and towers so
// gameplay (road corridor, collision, quests) is untouched.
import { VIEW_W, VIEW_H } from './config.js';
import {
  TOWNS, TOWERS, LANDMARKS, ROADS, RIVERS, DOCK,
  biomeAt, roadDistance,
} from './world-gen.js';
import { paintBiomeAt, biomeColor } from './terrain.js';
import { drawLabel } from './entities.js';
import { drawHud } from './render-hud.js';
import { currentObjective } from './quests.js';
import { daylight } from './state.js';
import { clamp, dist, hash2, valueNoise } from './random.js';

// World scale (GPT-agreed): 24 units = 1 m. Person 1.7 m (41u),
// ordinary tree 4 m (96u), big tree 7 m (168u), building 5 m
// (120u roof top), tower 22 m (528u), beast shoulder 1.45 m (35u).
const M = 24;

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, f, fog, fogRgb) {
  const [r, g, b] = hexRgb(hex);
  const m = (v, fv) => Math.round(clamp(v * f, 0, 255) * (1 - fog) + fv * fog);
  return `rgb(${m(r, fogRgb[0])},${m(g, fogRgb[1])},${m(b, fogRgb[2])})`;
}

export function heightAt(x, y) {
  const biome = biomeAt(x, y);
  if (biome === 'ocean' || biome === 'lake' || biome === 'river') return -7;
  let h = (valueNoise(x / 620, y / 620, 7) - 0.42) * 54
    + (valueNoise(x / 210, y / 210, 13) - 0.5) * 15;
  if (biome === 'snow') h += 30;
  if (biome === 'desert') h += Math.sin(x * 0.006 + y * 0.002) * 10 + 6;
  if (biome === 'forest') h += 10;
  if (biome === 'beach' || biome === 'shore') h = Math.min(h, 4);
  const rd = roadDistance(x, y);
  let flat = clamp((rd - 30) / 130, 0, 1);
  for (const t of TOWNS) flat = Math.min(flat, clamp((dist(x, y, t.x, t.y) - 250) / 260, 0, 1));
  for (const t of TOWERS) flat = Math.min(flat, clamp((dist(x, y, t.x, t.y) - 130) / 200, 0, 1));
  flat = Math.min(flat, clamp((dist(x, y, DOCK.x, DOCK.y) - 120) / 180, 0, 1));
  return h * flat + 2;
}

function cameraPose(state) {
  const p = state.player;
  const yaw = state.camera.yaw != null ? state.camera.yaw : (state.camera.angle || 0) - Math.PI / 2;
  const zoom = state.camera.zoom || 1.65;
  const back = clamp(370 / zoom, 215, 460);
  const up = clamp(155 / zoom, 85, 185);
  const eyeH = p.mode === 'beast' ? 40 : p.mode === 'boat' ? 36 : 24;
  const tx = p.x, ty = p.y, tz = heightAt(p.x, p.y) + eyeH;
  const cx = tx - Math.cos(yaw) * back;
  const cy = ty - Math.sin(yaw) * back;
  let cz = Math.max(heightAt(cx, cy) + 55, tz + up);
  // Camera collision: lift over any house near the camera->player
  // segment so foreground roofs never swallow the view (the house
  // itself also fades, see occluderAlpha).
  for (const h of state.world.houses) {
    if (segDist(h.x, h.y, cx, cy, tx, ty).d < 120) {
      cz = Math.max(cz, heightAt(h.x, h.y) + 165);
    }
  }
  return { yaw, tx, ty, tz, cx, cy, cz };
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
  const focal = (VIEW_H / 2) / Math.tan(0.46);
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
      return [VIEW_W / 2 + (c[0] / c[2]) * focal, VIEW_H / 2 - (c[1] / c[2]) * focal, c[2]];
    },
  };
}

class Scene {
  constructor(state, proj) {
    this.state = state; this.proj = proj; this.faces = [];
    const day = daylight(state.dayT);
    this.day = day;
    const sunA = -2.25 + state.dayT * 1.1;
    this.sun = [Math.cos(sunA) * 0.72, Math.sin(sunA) * 0.72, 0.42 + day * 0.62];
    const sl = Math.hypot(...this.sun); this.sun = this.sun.map((v) => v / sl);
    this.ambient = 0.36 + day * 0.34;
    this.fogRgb = day > 0.55 ? [196, 214, 222] : day > 0.3 ? [238, 183, 140] : [38, 48, 78];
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
    if (viewDot <= 0 && alpha >= 1) return;
    const cam = pts.map(([x, y, z]) => this.proj.toCam(x, y, z));
    const clipped = [];
    for (let i = 0; i < cam.length; i++) {
      const cur = cam[i], nxt = cam[(i + 1) % cam.length];
      if (cur[2] > 24) clipped.push(cur);
      if ((cur[2] > 24) !== (nxt[2] > 24)) {
        const t = (24 - cur[2]) / (nxt[2] - cur[2]);
        clipped.push([cur[0] + (nxt[0] - cur[0]) * t, cur[1] + (nxt[1] - cur[1]) * t, 24]);
      }
    }
    if (clipped.length < 3) return;
    const depth = clipped.reduce((s, p) => s + p[2], 0) / clipped.length + (opts.bias || 0);
    if (depth > 4600) return;
    const lit = this.ambient + Math.max(0, nx * this.sun[0] + ny * this.sun[1] + nz * this.sun[2]) * (0.28 + this.day * 0.42);
    const fog = clamp((depth - 900) / 3000, 0, 0.82);
    this.faces.push({
      pts: clipped.map((p) => this.proj.toScreen(p)),
      depth, alpha, noStroke: !!opts.noStroke,
      fill: shade(color, lit, fog, this.fogRgb),
    });
  }
  quad(a, b, c, d, color, alpha, opts) { this.face([a, b, c, d], color, alpha, opts); }
  tri(a, b, c, color, alpha, opts) { this.face([a, b, c], color, alpha, opts); }
  box(x, y, z0, w, d, h, color, yaw = 0, topColor = null, alpha = 1, opts) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx, ly, lz) => [x + lx * c - ly * s, y + lx * s + ly * c, z0 + lz];
    const hw = w / 2, hd = d / 2;
    this.quad(P(-hw, -hd, h), P(hw, -hd, h), P(hw, hd, h), P(-hw, hd, h), topColor || color, alpha, opts);
    this.quad(P(-hw, hd, 0), P(hw, hd, 0), P(hw, hd, h), P(-hw, hd, h), color, alpha, opts);
    this.quad(P(hw, -hd, 0), P(-hw, -hd, 0), P(-hw, -hd, h), P(hw, -hd, h), color, alpha, opts);
    this.quad(P(hw, hd, 0), P(hw, -hd, 0), P(hw, -hd, h), P(hw, hd, h), color, alpha, opts);
    this.quad(P(-hw, -hd, 0), P(-hw, hd, 0), P(-hw, hd, h), P(-hw, -hd, h), color, alpha, opts);
  }
  cone(x, y, z0, r, h, color, seg = 7, seed = 0, alpha = 1) {
    const apex = [x, y, z0 + h];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2 + seed, a1 = ((i + 1) / seg) * Math.PI * 2 + seed;
      this.tri([x + Math.cos(a0) * r, y + Math.sin(a0) * r, z0],
        [x + Math.cos(a1) * r, y + Math.sin(a1) * r, z0], apex, color, alpha);
    }
  }
  cylinder(x, y, z0, r0, r1, h, color, seg = 8, cap = true, alpha = 1) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      this.quad(
        [x + Math.cos(a0) * r0, y + Math.sin(a0) * r0, z0],
        [x + Math.cos(a1) * r0, y + Math.sin(a1) * r0, z0],
        [x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, z0 + h],
        [x + Math.cos(a0) * r1, y + Math.sin(a0) * r1, z0 + h], color, alpha);
      if (cap) this.tri([x, y, z0 + h],
        [x + Math.cos(a0) * r1, y + Math.sin(a0) * r1, z0 + h],
        [x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, z0 + h], color, alpha);
    }
  }
  sphere(x, y, z, r, color, alpha = 1, rz = r) {
    const top = [x, y, z + rz], bot = [x, y, z - rz];
    const ring = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ring.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z]);
    }
    for (let i = 0; i < 6; i++) {
      this.tri(ring[i], ring[(i + 1) % 6], top, color, alpha);
      this.tri(ring[(i + 1) % 6], ring[i], bot, color, alpha);
    }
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
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = f.fill;
      ctx.beginPath();
      ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
      ctx.closePath(); ctx.fill();
      if (!f.noStroke) { ctx.strokeStyle = f.fill; ctx.lineWidth = 1.2; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }
}

function buildTerrain(scene, state) {
  const p = state.player;
  const step = 68, R = 1600;
  const i0 = Math.floor((p.x - R) / step), i1 = Math.ceil((p.x + R) / step);
  const j0 = Math.floor((p.y - R) / step), j1 = Math.ceil((p.y + R) / step);
  const yaw = scene.proj.pose.yaw;
  const fx = Math.cos(yaw), fy = Math.sin(yaw);
  // Shared jittered vertices: no regular grid, no cracks between
  // cells. Water vertices ride a travelling wave, so the surface
  // breaks into irregular facets instead of a checkerboard.
  const vertex = (i, j) => {
    const x = i * step + (hash2(i, j, 91) - 0.5) * 38;
    const y = j * step + (hash2(j, i, 97) - 0.5) * 38;
    const biome = paintBiomeAt(x, y);
    const water = biome === 'ocean' || biome === 'lake' || biome === 'river';
    const z = water
      ? -7 + Math.sin(state.time * 1.7 + x * 0.018 + y * 0.011) * 0.38
        + Math.sin(state.time * 0.9 - x * 0.007 + y * 0.02) * 0.22
      : heightAt(x, y);
    return [x, y, z];
  };
  for (let i = i0; i < i1; i++) {
    for (let j = j0; j < j1; j++) {
      const mx = (i + 0.5) * step, my = (j + 0.5) * step;
      const dx = mx - p.x, dy = my - p.y;
      const d = Math.hypot(dx, dy);
      if (d > R) continue;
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
        const color = water
          ? biomeColor(biome, 0, 0)
          : biomeColor(biome, Math.floor(cx / 170) + k * 3, Math.floor(cy / 170) + k);
        scene.tri(t[0], t[1], t[2], color, 1, { bias: 700, noStroke: true });
      }
    }
  }
}

function ribbon(scene, line, width, color, lift, state, maxDist = 2100) {
  const p = state.player;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1];
    const len = dist(ax, ay, bx, by);
    const steps = Math.max(1, Math.ceil(len / 55));
    const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps;
      const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0;
      const x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1;
      if (dist(p.x, p.y, (x0 + x1) / 2, (y0 + y1) / 2) > maxDist) continue;
      const w = width / 2;
      const H = (x, y) => Math.max(heightAt(x, y), -2) + lift;
      scene.quad(
        [x0 + nx * w, y0 + ny * w, H(x0 + nx * w, y0 + ny * w)],
        [x0 - nx * w, y0 - ny * w, H(x0 - nx * w, y0 - ny * w)],
        [x1 - nx * w, y1 - ny * w, H(x1 - nx * w, y1 - ny * w)],
        [x1 + nx * w, y1 + ny * w, H(x1 + nx * w, y1 + ny * w)], color, 1,
        { bias: 560, noStroke: true });
    }
  }
}

function buildRoadsAndTowns(scene, state) {
  for (const road of ROADS) ribbon(scene, road, 62, '#C9A86A', 4.2, state);
  for (const road of ROADS) ribbon(scene, road, 40, '#DDBE82', 5.0, state);
  for (const river of RIVERS) ribbon(scene, river, 74, '#2E8AA8', 0.4, state);
  for (const b of state.world.bridges) {
    if (dist(state.player.x, state.player.y, b.x0, b.y0) > 1900) continue;
    const ang = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
    const len = dist(b.x0, b.y0, b.x1, b.y1) + 40;
    scene.box((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 3, len, 66, 7, '#8A6238', ang, '#A87C4A', 1, { bias: -60 });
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
    const seg = 18, r = 150;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      scene.tri([town.x, town.y, heightAt(town.x, town.y) + 2.4],
        [town.x + Math.cos(a0) * r, town.y + Math.sin(a0) * r, heightAt(town.x + Math.cos(a0) * r, town.y + Math.sin(a0) * r) + 2.4],
        [town.x + Math.cos(a1) * r, town.y + Math.sin(a1) * r, heightAt(town.x + Math.cos(a1) * r, town.y + Math.sin(a1) * r) + 2.4],
        town.plaza[i % 2], 1, { bias: 540, noStroke: true });
    }
  }
  scene.box(DOCK.x - 30, DOCK.y, 2, 190, 44, 8, '#8A6238', 0, '#A87C4A', 1, { bias: -60 });
}

function buildHouse(scene, house) {
  if (dist(scene.proj.pose.cx, scene.proj.pose.cy, house.x, house.y) < 145) return;
  const z = heightAt(house.x, house.y);
  const yaw = hash2(house.x, house.y, 5) * Math.PI;
  const w = house.w * 1.15, d = house.h * 1.15;
  const h = 62 + house.seed * 18;            // wall top
  const rh = 112 + house.seed * 16;          // roof top = 5 m
  const alpha = occluderAlpha(scene, house.x, house.y, 215, 0.06);
  scene.box(house.x, house.y, z, w, d, h, house.wall, yaw, null, alpha);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, ly, lz) => [house.x + lx * c - ly * s, house.y + lx * s + ly * c, z + lz];
  const hw = w / 2 + 7, hd = d / 2 + 7;
  scene.quad(P(-hw, -hd, h), P(hw, -hd, h), P(hw, 0, rh), P(-hw, 0, rh), house.roof, alpha);
  scene.quad(P(hw, hd, h), P(-hw, hd, h), P(-hw, 0, rh), P(hw, 0, rh), house.roof, alpha);
  scene.tri(P(-hw, -hd, h), P(-hw, 0, rh), P(-hw, hd, h), house.wall, alpha);
  scene.tri(P(hw, hd, h), P(hw, 0, rh), P(hw, -hd, h), house.wall, alpha);
  if (house.chimney) {
    const cp = P(w * 0.24, 0, 0);
    scene.box(cp[0], cp[1], z + rh - 16, 12, 12, 34, '#9A8A7A', yaw, null, alpha);
  }
  // Door + window sit proud of the wall face (d/2), not the eaves.
  const face = d / 2 + 1.4;
  scene.quad(P(-9, face, 0), P(9, face, 0), P(9, face, 34), P(-9, face, 34), '#5A3E22', alpha);
  if (1 - scene.day > 0.25) {
    scene.quad(P(-30, face, 26), P(-16, face, 26), P(-16, face, 44), P(-30, face, 44), '#FFC978', alpha * 0.92);
    scene.quad(P(16, face, 26), P(30, face, 26), P(30, face, 44), P(16, face, 44), '#FFC978', alpha * 0.92);
  }
}

function buildTree(scene, tree, time) {
  if (dist(scene.proj.pose.cx, scene.proj.pose.cy, tree.x, tree.y) < 75) return;
  const z = heightAt(tree.x, tree.y);
  const sway = Math.sin(time * 1.1 + tree.seed * 9) * 1.2;
  const alpha = occluderAlpha(scene, tree.x, tree.y, 92, 0.14);
  // Ordinary tree 4 m; roughly one in ten is a 7 m big tree.
  const big = tree.seed > 0.9 && tree.kind !== 'cactus' && tree.kind !== 'palm';
  let H = big ? 7 * M * (0.92 + tree.seed * 0.12) : 4 * M * (tree.s / 0.81);
  if (tree.kind === 'darkpine') H *= 1.14;
  if (tree.kind === 'cactus') {
    scene.cylinder(tree.x, tree.y, z, 6, 4.5, H * 0.52, '#3E7D4E', 6, true, alpha);
    scene.cylinder(tree.x + 11, tree.y, z + H * 0.22, 4, 3.4, H * 0.26, '#478A57', 6, true, alpha);
    scene.sphere(tree.x, tree.y, z + H * 0.55, 4, '#E07856', alpha);
    return;
  }
  if (tree.kind === 'palm') {
    scene.cylinder(tree.x, tree.y, z, 4.2, 2.8, H * 0.78, '#8A6238', 6, true, alpha);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + tree.seed * 3;
      scene.tri([tree.x + sway, tree.y, z + H * 0.82],
        [tree.x + Math.cos(a) * H * 0.42, tree.y + Math.sin(a) * H * 0.42, z + H * 0.62],
        [tree.x + Math.cos(a + 0.5) * H * 0.36, tree.y + Math.sin(a + 0.5) * H * 0.36, z + H * 0.68],
        '#3E9E5F', alpha);
    }
    return;
  }
  scene.cylinder(tree.x, tree.y, z, 4.2, 3, H * 0.34, '#6D4A2A', 6, true, alpha);
  const greens = {
    darkpine: ['#173D28', '#1D4A30', '#12331F'],
    snowpine: ['#2E5C6E', '#3A6E82', '#EAF4FA'],
    blossom: ['#E8A0B4', '#F2B8C6', '#D98CA6'],
    round: ['#4E8A3A', '#5C9A44', '#427A32'],
  }[tree.kind] || ['#4E8A3A', '#5C9A44', '#427A32'];
  if (tree.kind === 'darkpine' || tree.kind === 'snowpine') {
    scene.cone(tree.x + sway * 0.4, tree.y, z + H * 0.12, H * 0.34, H * 0.5, greens[0], 7, tree.seed * 3, alpha);
    scene.cone(tree.x + sway * 0.7, tree.y, z + H * 0.42, H * 0.24, H * 0.4, greens[1], 7, tree.seed * 5, alpha);
    scene.cone(tree.x + sway, tree.y, z + H * 0.68, H * 0.15, H * 0.32,
      tree.kind === 'snowpine' ? greens[2] : greens[1], 7, tree.seed * 7, alpha);
  } else {
    scene.sphere(tree.x + sway, tree.y, z + H * 0.68, H * 0.3, greens[0], alpha, H * 0.27);
    scene.sphere(tree.x - H * 0.17 + sway, tree.y + H * 0.06, z + H * 0.54, H * 0.2, greens[1], alpha, H * 0.18);
    scene.sphere(tree.x + H * 0.17 + sway, tree.y - H * 0.05, z + H * 0.56, H * 0.19, greens[2], alpha, H * 0.17);
  }
}

function buildTower(scene, tower, lit, time) {
  const z = heightAt(tower.x, tower.y);
  scene.cylinder(tower.x, tower.y, z, 46, 34, 420, '#E8E0CC', 9);
  scene.cylinder(tower.x, tower.y, z + 420, 42, 42, 28, tower.banner, 9);
  scene.cone(tower.x, tower.y, z + 448, 44, 62, '#8A4A3A', 9);
  scene.box(tower.x, tower.y + 42, z, 30, 16, 58, '#6D4A2A');
  const pulse = 1 + Math.sin(time * 2.6) * 0.12;
  if (lit) {
    scene.sphere(tower.x, tower.y, z + 22 * M, 16 * pulse, '#FFD98A');
    scene.cylinder(tower.x, tower.y, z + 510, 14, 34, 1000, '#FFE9B0', 8, false, 0.30);
  } else {
    scene.sphere(tower.x, tower.y, z + 22 * M - 6, 11, '#8A94A0');
  }
}

function buildLandmark(scene, lm, time) {
  const z = heightAt(lm.x, lm.y);
  if (lm.kind === 'lighthouse') {
    scene.cylinder(lm.x, lm.y, z, 30, 21, 250, '#F4EFE2', 8);
    scene.cylinder(lm.x, lm.y, z + 92, 26.5, 24.5, 44, '#D94F3D', 8, false);
    scene.cylinder(lm.x, lm.y, z + 184, 23, 21.5, 40, '#D94F3D', 8, false);
    scene.sphere(lm.x, lm.y, z + 268, 15, '#FFD98A');
    scene.cone(lm.x, lm.y, z + 278, 23, 36, '#33597E', 8);
  } else if (lm.kind === 'windmill') {
    scene.cylinder(lm.x, lm.y, z, 36, 24, 170, '#E8DCC2', 8);
    scene.cone(lm.x, lm.y, z + 170, 32, 48, '#B3542E', 8);
    const a = time * 0.7;
    for (let i = 0; i < 4; i++) {
      const ang = a + (i * Math.PI) / 2;
      scene.box(lm.x + Math.cos(ang) * 58, lm.y - 32, z + 170 + Math.sin(ang) * 58, 17, 5, 104, '#F1EBDD', 0);
    }
  } else if (lm.kind === 'giantpine') {
    scene.cylinder(lm.x, lm.y, z, 13, 8, 84, '#5A3E22', 7);
    scene.cone(lm.x, lm.y, z + 56, 62, 128, '#173D28', 8);
    scene.cone(lm.x, lm.y, z + 138, 44, 108, '#1D4A30', 8);
    scene.cone(lm.x, lm.y, z + 208, 26, 80, '#265C3A', 8);
  } else if (lm.kind === 'cave') {
    scene.sphere(lm.x, lm.y, z + 20, 58, '#6E7A84', 1, 44);
    scene.box(lm.x, lm.y + 58, z, 44, 18, 62, '#14181E');
    scene.cone(lm.x - 40, lm.y + 40, z, 13, 44, '#9ADBE8', 6);
    scene.cone(lm.x + 44, lm.y + 34, z, 10, 34, '#B8EAF4', 6);
  } else if (lm.kind === 'peak') {
    scene.cone(lm.x, lm.y, z - 10, 260, 420, '#7A8694', 8, 0.4);
    scene.cone(lm.x, lm.y, z + 270, 96, 150, '#F4FAFE', 8, 0.4);
  } else if (lm.kind === 'oasis') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      buildTree(scene, { x: lm.x + Math.cos(a) * 90, y: lm.y + Math.sin(a) * 70, kind: 'palm', s: 1.15, seed: i * 0.37 }, time);
    }
  } else if (lm.kind === 'whalebone') {
    for (let i = 0; i < 7; i++) {
      const t = i / 6, ang = Math.PI * t;
      scene.box(lm.x - 90 + t * 180, lm.y, z + Math.sin(ang) * 96, 13, 13, 60, '#F1EBDD', 0);
    }
  }
}

function buildPerson(scene, x, y, opts) {
  const { coat, skin, hair, hat, scale = 1, phase = 0, moving = false, yaw = 0, trim, zOff = 0, seated = false } = opts;
  const z = heightAt(x, y) + zOff;
  const sc = scale * (1.7 * M / 90.5); // authored 90.5u tall -> 1.7 m
  const bob = moving ? Math.abs(Math.sin(phase)) * 4 : Math.sin(phase * 0.4) * 1.2;
  const swing = moving ? Math.sin(phase) * 13 : 0;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, ly) => [x + lx * c - ly * s, y + lx * s + ly * c];
  if (seated) {
    // Legs along the beast's flanks, never through its body.
    for (const side of [1, -1]) {
      const pos = P(side * 30 * sc, 16 * sc);
      scene.box(pos[0], pos[1], z + 8 * sc, 15 * sc, 46 * sc, 15 * sc, '#4A4238', yaw);
    }
  } else {
    for (const side of [1, -1]) {
      const pos = P(side * 8 * sc, (side > 0 ? swing : -swing) * sc);
      scene.box(pos[0], pos[1], z, 11 * sc, 11 * sc, 30 * sc, '#4A4238', yaw);
    }
  }
  scene.box(x, y, z + 28 * sc + bob * sc, 30 * sc, 19 * sc, 36 * sc, coat, yaw);
  if (trim) scene.box(x, y, z + 28 * sc + bob * sc, 32 * sc, 21 * sc, 7 * sc, trim, yaw);
  for (const side of [1, -1]) {
    const pos = P(side * 20 * sc, (side > 0 ? -swing : swing) * 0.7 * sc);
    scene.box(pos[0], pos[1], z + 30 * sc + bob * sc, 9 * sc, 9 * sc, 32 * sc, coat, yaw);
  }
  scene.sphere(x, y, z + 76 * sc + bob * sc, 13.5 * sc, skin);
  if (hat === 'hood') scene.cone(x, y, z + 78 * sc + bob * sc, 17 * sc, 26 * sc, coat, 7);
  else if (hat === 'straw' || hat === 'souwester') {
    scene.cylinder(x, y, z + 86 * sc + bob * sc, 23 * sc, 23 * sc, 4 * sc, hat === 'straw' ? '#E3C878' : '#F2B33D', 8);
    scene.sphere(x, y, z + 90 * sc + bob * sc, 12 * sc, hat === 'straw' ? '#E3C878' : '#F2B33D');
  } else if (hat === 'furhood') scene.sphere(x, y, z + 78 * sc + bob * sc, 16 * sc, '#E8E2D4');
  else if (hat === 'scarf') scene.sphere(x, y, z + 79 * sc + bob * sc, 15 * sc, trim || '#C9452C');
  else if (hat === 'mushroom') scene.cone(x, y, z + 82 * sc + bob * sc, 21 * sc, 15 * sc, '#D94F3D', 8);
  else scene.sphere(x, y, z + 81 * sc + bob * sc, 13 * sc, hair || '#3A2A1E', 1, 11 * sc);
}

function buildBeast(scene, beast, rider, state) {
  const p = state.player;
  const x = rider ? p.x : beast.x, y = rider ? p.y : beast.y;
  const z = heightAt(x, y);
  const yaw = rider && p.moving ? Math.atan2(p.vy, p.vx) : (beast.facing > 0 ? 0 : Math.PI);
  const phase = rider ? p.phase : beast.phase;
  const bob = Math.abs(Math.sin(phase)) * 1.4;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, ly, lz) => [x + lx * c - ly * s, y + lx * s + ly * c, z + lz + bob];
  // Lofted body: octagonal sections tapering tail->shoulder, so
  // the silhouette is a beast, not a box. Shoulder top = 35u.
  const loft = (sections, color) => {
    const rings = sections.map(([lx, cz, ry, rz]) => {
      const ring = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        ring.push(P(lx, Math.cos(a) * ry, cz + Math.sin(a) * rz));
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
    scene.cylinder(pos[0], pos[1], z, 3.1, 4.4, 20, '#6E5136', 6);
    const hoof = P(lx + fwd + 2, ly, 0);
    scene.box(hoof[0], hoof[1], z, 8, 6, 4, '#4A3826', yaw);
  }
  for (const side of [1, -1]) {
    const ear = P(29, side * 5.5, 37);
    scene.cone(ear[0], ear[1], ear[2], 3, 9, '#6E5136', 5);
    const horn = P(33, side * 6.5, 35);
    scene.cone(horn[0], horn[1], horn[2], 2.4, 12, '#E8DCC2', 5);
    const eye = P(41, side * 5.4, 33.5);
    scene.sphere(eye[0], eye[1], eye[2], 1.35, '#241A12');
  }
  // Segmented tail curving down behind.
  let tx = -27, tz = 27;
  for (let i = 0; i < 3; i++) {
    const pos = P(tx - 5, 0, tz - 4);
    scene.box(pos[0], pos[1], pos[2], 11, 4.5 - i, 4.5 - i, '#6E5136', yaw);
    tx -= 9; tz -= 6;
  }
  const tuft = P(tx - 2, 0, tz);
  scene.sphere(tuft[0], tuft[1], tuft[2], 4, '#5A4230');
  // Saddle blanket + seat; rider hips rest on it, legs outside.
  scene.box(x, y, z + 33 + bob, 22, 25, 5, '#B3542E', yaw);
  scene.box(x, y, z + 37 + bob, 17, 15, 4, '#7A4A2A', yaw);
  if (rider) {
    buildPerson(scene, x, y, {
      coat: '#2E5C50', skin: '#E8B48C', hair: '#2C2118', hat: 'none',
      phase: p.phase, moving: false, yaw: yaw + Math.PI / 2, trim: '#D1A45F',
      zOff: 25, seated: true,
    });
  }
}

function buildBoat(scene, boat, rider, state) {
  const p = state.player;
  const x = rider ? p.x : boat.x, y = rider ? p.y : boat.y;
  const yaw = rider && p.moving ? Math.atan2(p.vy, p.vx) : (boat.facing > 0 ? 0 : Math.PI);
  const bob = Math.sin(state.time * 1.7) * 2.4;
  const z = -4 + bob;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (lx, ly, lz) => [x + lx * c - ly * s, y + lx * s + ly * c, z + lz];
  scene.quad(P(-58, -24, 26), P(34, -24, 26), P(74, 0, 30), P(-58, 24, 26), '#8A6238');
  scene.quad(P(-58, 24, 26), P(74, 0, 30), P(40, 0, 2), P(-44, 13, 2), '#75522E');
  scene.quad(P(74, 0, 30), P(34, -24, 26), P(-44, -13, 2), P(40, 0, 2), '#75522E');
  scene.quad(P(-58, -24, 26), P(-58, 24, 26), P(-44, 13, 2), P(-44, -13, 2), '#644626');
  scene.box(x, y, z + 24, 70, 36, 6, '#A87C4A', yaw);
  scene.cylinder(x - 4, y, z + 26, 3.6, 2.6, 94, '#6D4A2A', 6);
  scene.tri(P(-4, 0, 116), P(-4, 0, 34), P(-52, 0, 40), '#F1EBDD', 0.98);
  scene.tri(P(-4, 0, 116), P(36, 0, 44), P(-4, 0, 34), '#E8DCC2', 0.98);
  scene.sphere(x - 4, y, z + 123, 6, '#FFD98A');
  if (rider) {
    buildPerson(scene, x - 40, y + 12, {
      coat: '#2E5C50', skin: '#E8B48C', hair: '#2C2118', hat: 'none',
      phase: p.phase, moving: false, yaw: yaw + Math.PI / 2, trim: '#D1A45F', zOff: 33,
    });
  }
}

function buildAnimal(scene, animal) {
  const z = heightAt(animal.x, animal.y);
  const yaw = animal.facing > 0 ? 0 : Math.PI;
  if (animal.kind === 'gull') {
    const flap = Math.sin(animal.phase * 2) * 8;
    const gz = z + 62 + Math.sin(animal.phase) * 6;
    scene.tri([animal.x, animal.y, gz], [animal.x - 22, animal.y - 13, gz + flap], [animal.x - 5, animal.y + 8, gz], '#F4F7F5');
    scene.tri([animal.x, animal.y, gz], [animal.x - 5, animal.y - 8, gz], [animal.x - 22, animal.y + 13, gz + flap], '#E2EAE8');
    scene.sphere(animal.x + 5, animal.y, gz, 5, '#FFFFFF');
    return;
  }
  const colors = { deer: '#A87C50', goat: '#D8D2C4', sheep: '#F1EBDD', fox: '#D97B2F' };
  const col = colors[animal.kind] || '#A87C50';
  const dir = Math.cos(yaw);
  for (const [lx, ly] of [[9, 5], [9, -5], [-9, 5], [-9, -5]]) {
    scene.cylinder(animal.x + lx * dir, animal.y + ly, z, 2, 2.6, 15, '#6E5136', 5);
  }
  scene.sphere(animal.x, animal.y, z + 20, 15, col, 1, 9);
  scene.sphere(animal.x + 19 * dir, animal.y, z + 27, 7.5, col, 1, 6.5);
  if (animal.kind === 'deer') {
    scene.cone(animal.x + 19 * dir, animal.y - 5, z + 32, 2.2, 15, '#8A6238', 4);
    scene.cone(animal.x + 19 * dir, animal.y + 5, z + 32, 2.2, 15, '#8A6238', 4);
  }
  if (animal.kind === 'fox') scene.box(animal.x - 20 * dir, animal.y, z + 18, 16, 7, 7, '#E88F3D', yaw);
}

function drawSky(ctx, state, proj) {
  const day = daylight(state.dayT);
  const dusk = clamp(1 - Math.abs(day - 0.45) * 2.6, 0, 1);
  const top = day > 0.6 ? '#7FB2D9' : day > 0.32 ? '#5A6FA8' : '#141C33';
  const mid = dusk > 0.4 ? '#F2A65A' : day > 0.6 ? '#CFE4EE' : '#2A3552';
  const low = dusk > 0.4 ? '#F7C873' : day > 0.6 ? '#EAF2EE' : '#1C2742';
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.72);
  grad.addColorStop(0, top); grad.addColorStop(0.62, mid); grad.addColorStop(1, low);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sunYaw = -2.25 + state.dayT * 1.1;
  let rel = sunYaw - proj.pose.yaw;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.15) {
    const sx = VIEW_W / 2 + Math.tan(rel) * proj.focal;
    const sy = VIEW_H * (0.46 - day * 0.3);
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
      ctx.fillRect(hash2(i, 3, 71) * VIEW_W, hash2(i, 9, 73) * VIEW_H * 0.5, 2, 2);
    }
  }
  ctx.fillStyle = day > 0.35 ? 'rgba(255,250,240,0.75)' : 'rgba(90,104,140,0.5)';
  for (const cloud of state.clouds) {
    const c = proj.toCam(cloud.x, cloud.y, 520);
    if (c[2] < 200 || c[2] > 5200) continue;
    const [sx, sy] = proj.toScreen(c);
    const w = (240 * cloud.s / c[2]) * proj.focal;
    if (sx < -w || sx > VIEW_W + w || sy < -60 || sy > VIEW_H * 0.6) continue;
    ctx.beginPath();
    ctx.ellipse(sx, sy, w * 0.5, w * 0.13, 0, 0, 6.29);
    ctx.ellipse(sx - w * 0.28, sy + w * 0.04, w * 0.3, w * 0.1, 0, 0, 6.29);
    ctx.ellipse(sx + w * 0.3, sy + w * 0.03, w * 0.32, w * 0.11, 0, 0, 6.29);
    ctx.fill();
  }
}

function projectPoint(proj, x, y, z) {
  const c = proj.toCam(x, y, z);
  if (c[2] < 30) return null;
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
        const z = heightAt(a.x, a.y) + 22 * M + Math.sin(t * Math.PI) * 280;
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
    const marker = projectPoint(proj, obj.x, obj.y, heightAt(obj.x, obj.y) + 105 + Math.sin(state.time * 3) * 8);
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
    if (d < 620) items.push({ x: npc.x, y: npc.y, z: heightAt(npc.x, npc.y) + 56, text: npc.name, d });
  }
  for (const town of TOWNS) {
    const d = dist(p.x, p.y, town.x, town.y);
    if (d < 1500) items.push({ x: town.x, y: town.y, z: heightAt(town.x, town.y) + 155, text: town.name, d });
  }
  for (const tower of TOWERS) {
    const d = dist(p.x, p.y, tower.x, tower.y);
    if (d < 2400) items.push({ x: tower.x, y: tower.y, z: heightAt(tower.x, tower.y) + 22 * M + 42, text: tower.short, d });
  }
  items.sort((a, b) => a.d - b.d);
  const placed = [];
  for (const it of items) {
    const pt = projectPoint(proj, it.x, it.y, it.z);
    if (!pt || pt.depth < 90 || pt.sx < -80 || pt.sx > VIEW_W + 80 || pt.sy < 0 || pt.sy > VIEW_H) continue;
    if (placed.some(([px, py]) => Math.abs(px - pt.sx) < 58 && Math.abs(py - pt.sy) < 20)) continue;
    placed.push([pt.sx, pt.sy]);
    drawLabel(ctx, pt.sx, pt.sy, it.text, '#D1A45F', clamp(340 / pt.depth, 0.55, 1.05), 0);
  }
}

function drawWeather3d(ctx, state) {
  const kind = state.weather.kind;
  const colors = {
    rain: 'rgba(190,220,245,0.75)', snow: 'rgba(255,255,255,0.9)',
    petals: 'rgba(246,200,214,0.85)', sand: 'rgba(240,200,140,0.8)',
    salt: 'rgba(255,252,240,0.8)', spores: 'rgba(170,230,190,0.7)', motes: 'rgba(255,230,170,0.65)',
  };
  ctx.save();
  ctx.fillStyle = colors[kind] || colors.motes;
  ctx.strokeStyle = colors[kind] || colors.motes;
  for (const drop of state.weather.drops.slice(0, 90)) {
    const speed = kind === 'rain' ? 620 : 90;
    const x = ((drop.x * VIEW_W + state.time * (kind === 'rain' ? -140 : 26) * drop.s) % VIEW_W + VIEW_W) % VIEW_W;
    const y = ((drop.y * VIEW_H + state.time * speed * drop.s) % VIEW_H + VIEW_H) % VIEW_H;
    if (kind === 'rain') {
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 17); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(x, y, kind === 'snow' ? 2.6 : 2.1, 0, 6.29); ctx.fill();
    }
  }
  ctx.restore();
}

export function renderScene(ctx, state) {
  const pose = cameraPose(state);
  const proj = makeProjector(pose);
  const scene = new Scene(state, proj);
  const p = state.player;
  const near = (x, y, r) => dist(p.x, p.y, x, y) < r;

  drawSky(ctx, state, proj);
  buildTerrain(scene, state);
  buildRoadsAndTowns(scene, state);

  for (const m of state.world.mountains) {
    if (!near(m.x, m.y, 4600)) continue;
    const z = heightAt(m.x, m.y);
    scene.cone(m.x, m.y, z - 16, m.s * 2.6, m.s * 3.4, m.snow ? '#8A9AAD' : '#6E7E72', 7, m.x * 0.01);
    if (m.snow) scene.cone(m.x, m.y, z + m.s * 2.2, m.s * 1.05, m.s * 1.25, '#F4FAFE', 7, m.x * 0.01);
  }
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lake') continue;
    if (near(lm.x, lm.y, lm.kind === 'peak' ? 4200 : 2400)) buildLandmark(scene, lm, state.time);
  }
  for (const tower of TOWERS) {
    if (near(tower.x, tower.y, 4200)) buildTower(scene, tower, state.quest.litTowers.has(tower.id), state.time);
  }
  for (const house of state.world.houses) if (near(house.x, house.y, 1900)) buildHouse(scene, house);
  for (const tree of state.world.trees) if (near(tree.x, tree.y, 1400)) buildTree(scene, tree, state.time);
  for (const rock of state.world.rocks) {
    if (!near(rock.x, rock.y, 1500)) continue;
    scene.sphere(rock.x, rock.y, heightAt(rock.x, rock.y) + 5 * rock.s, 15 * rock.s, rock.snow ? '#C9D6DE' : '#8A8D90', occluderAlpha(scene, rock.x, rock.y, 62, 0.25), 10 * rock.s);
  }
  for (const crystal of state.world.crystals) {
    if (crystal.taken || !near(crystal.x, crystal.y, 1500)) continue;
    const z = heightAt(crystal.x, crystal.y);
    const bob = Math.sin(state.time * 2.2 + crystal.seed * 8) * 5;
    scene.cone(crystal.x, crystal.y, z + 6 + bob, 11, 40, '#9ADBE8', 6, crystal.seed * 3);
    scene.cone(crystal.x + 13, crystal.y + 7, z + 5 + bob, 7, 27, '#B8EAF4', 6, crystal.seed * 5);
    scene.sphere(crystal.x, crystal.y, z + 52 + bob, 5, '#E6FAFF');
  }
  for (const lamp of state.world.lamps) {
    if (!near(lamp.x, lamp.y, 1500)) continue;
    if (dist(pose.cx, pose.cy, lamp.x, lamp.y) < 64) continue;
    const z = heightAt(lamp.x, lamp.y);
    const la = occluderAlpha(scene, lamp.x, lamp.y, 46, 0.15);
    scene.cylinder(lamp.x, lamp.y, z, 2.6, 2.2, 66, '#3A3428', 5, true, la);
    scene.sphere(lamp.x, lamp.y, z + 73, 7.5, scene.day < 0.55 ? '#FFD98A' : '#E8DCC2', la);
  }
  for (const sign of state.world.signs) {
    if (!near(sign.x, sign.y, 1200)) continue;
    if (dist(pose.cx, pose.cy, sign.x, sign.y) < 78) continue;
    const z = heightAt(sign.x, sign.y);
    const sa = occluderAlpha(scene, sign.x, sign.y, 52, 0.15);
    scene.box(sign.x, sign.y, z, 6, 6, 40, '#6D4A2A', 0, null, sa);
    scene.box(sign.x, sign.y, z + 33, 46, 6, 23, '#A87C4A', hash2(sign.x, sign.y, 3) * 1.2, null, sa);
  }
  for (const animal of state.world.animals) if (near(animal.x, animal.y, 1500)) buildAnimal(scene, animal);
  for (const npc of state.world.npcs) {
    if (!near(npc.x, npc.y, 1500)) continue;
    buildPerson(scene, npc.x, npc.y, {
      coat: npc.color, skin: npc.look.skin, hair: npc.look.hair,
      hat: npc.look.hat, trim: npc.look.trim, scale: npc.look.build,
      phase: npc.phase, moving: npc.moving, yaw: npc.facing > 0 ? Math.PI / 2 : -Math.PI / 2,
    });
  }
  if (p.mode !== 'beast' && near(state.vehicles.beast.x, state.vehicles.beast.y, 1600)) {
    buildBeast(scene, state.vehicles.beast, false, state);
  }
  if (p.mode !== 'boat' && near(state.vehicles.boat.x, state.vehicles.boat.y, 1600)) {
    buildBoat(scene, state.vehicles.boat, false, state);
  }
  if (p.mode === 'beast') buildBeast(scene, state.vehicles.beast, true, state);
  else if (p.mode === 'boat') buildBoat(scene, state.vehicles.boat, true, state);
  else {
    const yaw = p.moving ? Math.atan2(p.vy, p.vx) + Math.PI / 2 : pose.yaw + Math.PI / 2;
    buildPerson(scene, p.x, p.y, {
      coat: '#2E5C50', skin: '#E8B48C', hair: '#2C2118', hat: 'none',
      phase: p.phase, moving: p.moving, yaw, trim: '#D1A45F',
    });
    const z = heightAt(p.x, p.y);
    scene.cylinder(p.x + 13, p.y, z, 1.8, 1.4, 50, '#6D4A2A', 5);
    scene.sphere(p.x + 13, p.y, z + 54, 4.5, '#FFD98A');
  }

  scene.draw(ctx);
  drawBeamsAndRoute(ctx, state, proj);
  drawLabels3d(ctx, state, proj);
  drawWeather3d(ctx, state);

  const day = daylight(state.dayT);
  if (day < 0.62) {
    ctx.fillStyle = `rgba(24,32,66,${(0.62 - day) * 0.42})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawHud(ctx, state, VIEW_W, VIEW_H);
}
