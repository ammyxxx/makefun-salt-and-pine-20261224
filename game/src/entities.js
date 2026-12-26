// Everything that stands on the terrain, drawn as 2.5D canvas art with
// shadows and height: pines, houses, survey towers, the surveyor,
// Bramble the land-beast, the skiff, townsfolk and wild animals.
// Pseudo-height (verdict C): bright top faces, dark east sides and
// contact shadows on every structure, depth by the renderer's Y-sort.
import { FONT_BODY, HORIZON } from './config.js';
import { clamp } from './random.js';

// Contact shadow: radial-gradient soft falloff (no hard ellipse edge)
// plus a tighter core, grounds every entity on the terrain.
export function drawShadow(ctx, x, y, rx, ry) {
  ctx.save();
  ctx.translate(x + rx * 0.4, y + ry * 0.5);
  ctx.scale(1, ry / Math.max(1, rx));
  const grad = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx * 1.45);
  grad.addColorStop(0, 'rgba(16,36,32,0.42)');
  grad.addColorStop(0.55, 'rgba(20,44,40,0.24)');
  grad.addColorStop(1, 'rgba(24,53,47,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0, 0, rx * 1.45, 0, 6.29); ctx.fill();
  ctx.restore();
}

export function drawLabel(ctx, x, y, text, accent = '#D1A45F', scale = 1, counterAngle = 0) {
  ctx.save();
  // Counter-rotate so labels stay readable however the camera turns.
  ctx.translate(x, y);
  ctx.rotate(counterAngle);
  ctx.font = `bold ${Math.round(17 * scale)}px ${FONT_BODY}`;
  const w = ctx.measureText(text).width + 22 * scale;
  const h = 28 * scale;
  ctx.shadowColor = 'rgba(10,24,23,0.4)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = 'rgba(23,44,43,0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 9 * scale);
  ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#F1EBDD';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

export function drawTree(ctx, tree, time) {
  const { x, y, s } = tree;
  const sway = Math.sin(time * 1.3 + tree.seed * 20) * 2.2;
  drawShadow(ctx, x, y + 4, 26 * s, 9 * s);
  ctx.fillStyle = '#6d4a2a';
  ctx.fillRect(x - 4 * s, y - 26 * s, 8 * s, 30 * s);
  ctx.strokeStyle = 'rgba(50,32,16,0.65)';
  ctx.lineWidth = 1.6 * s; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 1.5 * s, y - 24 * s); ctx.lineTo(x - 2 * s, y + 2 * s);
  ctx.moveTo(x + 2 * s, y - 22 * s); ctx.lineTo(x + 1.5 * s, y + 2 * s);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,230,180,0.35)';
  ctx.fillRect(x - 4 * s, y - 26 * s, 2 * s, 30 * s);
  if (tree.kind === 'cactus') {
    // dune cactus: ribbed column, two arms, flower crown — no palms here
    drawShadow(ctx, x, y + 4, 20 * s, 7 * s);
    ctx.strokeStyle = '#2e8b57'; ctx.lineCap = 'round';
    ctx.lineWidth = 17 * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 74 * s); ctx.stroke();
    ctx.lineWidth = 11 * s;
    ctx.beginPath(); ctx.moveTo(x - 4 * s, y - 42 * s);
    ctx.quadraticCurveTo(x - 24 * s, y - 44 * s, x - 24 * s, y - 64 * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 4 * s, y - 54 * s);
    ctx.quadraticCurveTo(x + 22 * s, y - 56 * s, x + 22 * s, y - 76 * s); ctx.stroke();
    ctx.strokeStyle = 'rgba(20,90,50,0.6)'; ctx.lineWidth = 2 * s;
    for (const off of [-4, 0, 4]) {
      ctx.beginPath(); ctx.moveTo(x + off * s, y - 6 * s); ctx.lineTo(x + off * s, y - 70 * s); ctx.stroke();
    }
    ctx.fillStyle = '#f2a7c3';
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 5 * s, y - 80 * s + Math.sin(a) * 3.4 * s, 3.6 * s, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = '#f6d365';
    ctx.beginPath(); ctx.arc(x, y - 80 * s, 3 * s, 0, 6.29); ctx.fill();
    return;
  }
  if (tree.kind === 'pine' || tree.kind === 'darkpine' || tree.kind === 'snowpine') {
    const greens = tree.kind === 'snowpine' ? ['#2a5f6e', '#33707f', '#3d8291']
      : tree.kind === 'darkpine' ? ['#123d26', '#17492d', '#1d5736']
      : tree.snow ? ['#2f6b57', '#35755f', '#3d8168'] : ['#256b46', '#2c7a50', '#35915c'];
    const tall = tree.kind === 'darkpine' ? 1.28 : tree.kind === 'snowpine' ? 1.1 : 1;
    for (let i = 0; i < 3; i++) {
      const w = (44 - i * 11) * s, top = y - (96 - i * 26) * s * tall, base = y - (30 + i * 22) * s * tall;
      ctx.fillStyle = greens[i];
      ctx.beginPath();
      ctx.moveTo(x + sway * (i + 1) * 0.5, top);
      ctx.lineTo(x - w / 2, base);
      ctx.lineTo(x + w / 2, base);
      ctx.closePath(); ctx.fill();
      if (HORIZON.pseudoHeight) {
        // Sunlit west edge, shaded east edge on each pine tier.
        ctx.fillStyle = 'rgba(255,240,190,0.20)';
        ctx.beginPath();
        ctx.moveTo(x + sway * (i + 1) * 0.5, top);
        ctx.lineTo(x - w / 2, base);
        ctx.lineTo(x - w * 0.12, base);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(10,34,28,0.22)';
        ctx.beginPath();
        ctx.moveTo(x + sway * (i + 1) * 0.5, top);
        ctx.lineTo(x + w * 0.14, base);
        ctx.lineTo(x + w / 2, base);
        ctx.closePath(); ctx.fill();
      }
      // needle fringe along each tier's lower edge
      ctx.strokeStyle = 'rgba(16,52,34,0.55)';
      ctx.lineWidth = 2 * s; ctx.lineCap = 'round';
      for (let n = 0; n < 7; n++) {
        const nx = x - w / 2 + (n / 6) * w;
        ctx.beginPath();
        ctx.moveTo(nx, base - 2 * s);
        ctx.lineTo(nx + (n - 3) * 1.6 * s, base + 5 * s);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(190,240,180,0.35)';
      for (let n = 0; n < 4; n++) {
        const nx = x - w * 0.3 + n * w * 0.16;
        ctx.beginPath(); ctx.arc(nx, base - (base - top) * 0.45, 2.2 * s, 0, 6.29); ctx.fill();
      }
      if (tree.snow || tree.kind === 'snowpine') {
        // heavy snow load: white cap + snow shelf on every tier
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.beginPath();
        ctx.moveTo(x + sway * (i + 1) * 0.5, top);
        ctx.lineTo(x - w * 0.3, top + (base - top) * 0.55);
        ctx.lineTo(x + w * 0.3, top + (base - top) * 0.55);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.ellipse(x - w * 0.24, base - 3 * s, w * 0.2, 4.5 * s, 0.15, 0, 6.29);
        ctx.ellipse(x + w * 0.26, base - 3 * s, w * 0.18, 4 * s, -0.15, 0, 6.29);
        ctx.fill();
      }
    }
  } else if (tree.kind === 'palm') {
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 7 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 8 * s, y - 42 * s, x + 20 * s + sway, y - 72 * s);
    ctx.stroke();
    const topX = x + 20 * s + sway, topY = y - 72 * s;
    ctx.strokeStyle = '#2e9e5b';
    ctx.lineWidth = 5 * s;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + tree.seed;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(topX + Math.cos(a) * 30 * s, topY + Math.sin(a) * 14 * s - 12 * s,
        topX + Math.cos(a) * 44 * s, topY + Math.sin(a) * 22 * s + 8 * s);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath(); ctx.arc(topX - 5 * s, topY + 6 * s, 5 * s, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(topX + 6 * s, topY + 7 * s, 5 * s, 0, 6.29); ctx.fill();
  } else {
    const blobs = [[0, -72, 34], [-26, -52, 25], [26, -54, 26], [-8, -88, 26], [14, -84, 24]];
    const blossom = tree.kind === 'blossom';
    const greens = blossom ? ['#e88bb4', '#f2a7c3', '#f7c3d6', '#e87fa8']
      : ['#357f3a', '#3d9142', '#47a34b', '#55b558'];
    // dark under-canopy first: depth instead of flat lollipop circles
    ctx.fillStyle = blossom ? 'rgba(150,80,110,0.9)' : 'rgba(22,66,34,0.9)';
    ctx.beginPath(); ctx.ellipse(x + sway, y - 48 * s, 40 * s, 26 * s, 0, 0, 6.29); ctx.fill();
    blobs.forEach(([dx, dy, r], i) => {
      const g = ctx.createRadialGradient(
        x + (dx - r * 0.35) * s + sway, y + (dy - r * 0.4) * s, r * s * 0.2,
        x + dx * s + sway, y + dy * s, r * s);
      g.addColorStop(0, greens[(i + 2) % greens.length]);
      g.addColorStop(1, greens[i % greens.length]);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x + dx * s + sway, y + dy * s, r * s, 0, 6.29); ctx.fill();
    });
    // leaf-cluster speckles + warm rim light on the sun side
    for (let i = 0; i < 14; i++) {
      const a = tree.seed * 17 + i * 2.4, rr = (10 + (i % 5) * 6) * s;
      ctx.fillStyle = blossom ? (i % 3 ? 'rgba(255,255,255,0.75)' : 'rgba(217,79,120,0.6)')
        : i % 3 ? 'rgba(150,220,130,0.5)' : 'rgba(255,240,180,0.55)';
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * rr + sway, y - 70 * s + Math.sin(a) * rr * 0.72, 2.6 * s, 0, 6.29);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,220,0.4)';
    ctx.beginPath(); ctx.arc(x - 14 * s + sway, y - 86 * s, 12 * s, 0, 6.29); ctx.fill();
    if (tree.seed > 0.6) {
      ctx.fillStyle = '#ef6f53';
      for (let i = 0; i < 5; i++) {
        const a = tree.seed * 9 + i * 1.7;
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * 26 * s, y - 66 * s + Math.sin(a) * 18 * s, 3.4 * s, 0, 6.29); ctx.fill();
      }
    }
  }
}

export function drawRock(ctx, rock) {
  const { x, y, s } = rock;
  drawShadow(ctx, x, y + 3, 20 * s, 7 * s);
  ctx.fillStyle = '#8d99a4';
  ctx.beginPath();
  ctx.moveTo(x - 20 * s, y + 6 * s);
  ctx.lineTo(x - 12 * s, y - 16 * s);
  ctx.lineTo(x + 4 * s, y - 24 * s);
  ctx.lineTo(x + 19 * s, y - 8 * s);
  ctx.lineTo(x + 21 * s, y + 6 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a7b4be';
  ctx.beginPath();
  ctx.moveTo(x - 12 * s, y - 16 * s);
  ctx.lineTo(x + 4 * s, y - 24 * s);
  ctx.lineTo(x + 8 * s, y - 4 * s);
  ctx.lineTo(x - 4 * s, y + 2 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(70,86,98,0.55)';
  ctx.beginPath();
  ctx.moveTo(x + 8 * s, y - 4 * s);
  ctx.lineTo(x + 19 * s, y - 8 * s);
  ctx.lineTo(x + 21 * s, y + 6 * s);
  ctx.lineTo(x + 4 * s, y + 6 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,255,0.7)';
  ctx.lineWidth = 2 * s; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 12 * s, y - 16 * s); ctx.lineTo(x + 4 * s, y - 24 * s);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(80,96,108,0.6)';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(x - 2 * s, y - 14 * s); ctx.lineTo(x + 3 * s, y - 4 * s); ctx.lineTo(x - 1 * s, y + 3 * s);
  ctx.stroke();
  ctx.fillStyle = 'rgba(110,160,90,0.55)';
  ctx.beginPath(); ctx.ellipse(x - 9 * s, y + 3 * s, 6 * s, 3 * s, 0.3, 0, 6.29); ctx.fill();
  if (rock.snow) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(x + 2 * s, y - 20 * s, 11 * s, 5 * s, -0.2, 0, 6.29); ctx.fill();
  }
}

export function drawMountain(ctx, m) {
  const { x, y, s } = m;
  drawShadow(ctx, x, y + s * 0.32, s * 0.85, s * 0.2);
  ctx.fillStyle = m.snow ? '#7d93a8' : '#6f8f6a';
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.42);
  ctx.lineTo(x, y - s * 0.95);
  ctx.lineTo(x + s, y + s * 0.42);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = m.snow ? '#5f7a92' : '#5c7d58';
  ctx.beginPath();
  ctx.moveTo(x, y - s * 0.95);
  ctx.lineTo(x + s, y + s * 0.42);
  ctx.lineTo(x + s * 0.18, y + s * 0.42);
  ctx.closePath(); ctx.fill();
  if (m.snow) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.3, y - s * 0.52);
    ctx.lineTo(x, y - s * 0.95);
    ctx.lineTo(x + s * 0.3, y - s * 0.52);
    ctx.lineTo(x + s * 0.12, y - s * 0.62);
    ctx.lineTo(x, y - s * 0.48);
    ctx.lineTo(x - s * 0.14, y - s * 0.64);
    ctx.closePath(); ctx.fill();
  }
}

export function drawHouse(ctx, house, time) {
  const { x, y, w, h } = house;
  drawShadow(ctx, x, y + h * 0.42, w * 0.62, 13);
  // side wall (east face) gives the building its height
  ctx.fillStyle = '#d9c49c';
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y - h * 0.28);
  ctx.lineTo(x + w / 2 + 16, y - h * 0.44);
  ctx.lineTo(x + w / 2 + 16, y + h * 0.26);
  ctx.lineTo(x + w / 2, y + h * 0.42);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = house.wall;
  ctx.fillRect(x - w / 2, y - h * 0.28, w, h * 0.7);
  ctx.strokeStyle = 'rgba(120,90,55,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x - w / 2, y - h * 0.28, w, h * 0.7);
  // roof prism
  ctx.fillStyle = house.roof;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 9, y - h * 0.28);
  ctx.lineTo(x, y - h * 0.28 - h * 0.52);
  ctx.lineTo(x + w / 2 + 9, y - h * 0.28);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.28 - h * 0.52);
  ctx.lineTo(x + w / 2 + 9, y - h * 0.28);
  ctx.lineTo(x + w / 2 + 25, y - h * 0.44);
  ctx.lineTo(x + 16, y - h * 0.44 - h * 0.52);
  ctx.closePath(); ctx.fill();
  if (HORIZON.pseudoHeight) {
    // Bright west roof slope + lit ridge line: the top face catches
    // the sun while the east side above stays in shade.
    ctx.fillStyle = 'rgba(255,240,205,0.30)';
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 9, y - h * 0.28);
    ctx.lineTo(x, y - h * 0.28 - h * 0.52);
    ctx.lineTo(x + 16, y - h * 0.44 - h * 0.52);
    ctx.lineTo(x - w / 2 + 7, y - h * 0.44);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,220,0.85)';
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y - h * 0.28 - h * 0.52);
    ctx.lineTo(x + 16, y - h * 0.44 - h * 0.52);
    ctx.stroke();
  }
  // roof tile rows with staggered seams — material, not a flat prism
  ctx.strokeStyle = 'rgba(90,50,30,0.5)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    ctx.beginPath();
    ctx.moveTo(x - (w / 2 + 9) * (1 - t), y - h * 0.28 - h * 0.52 * t);
    ctx.lineTo(x + (w / 2 + 9) * (1 - t), y - h * 0.28 - h * 0.52 * t);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,235,200,0.28)';
    ctx.beginPath();
    ctx.moveTo(x - (w / 2 + 9) * (1 - t), y - h * 0.28 - h * 0.52 * t + 2.5);
    ctx.lineTo(x + (w / 2 + 9) * (1 - t), y - h * 0.28 - h * 0.52 * t + 2.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(90,50,30,0.5)';
  }
  // wall plank lines + stone foundation strip
  ctx.strokeStyle = 'rgba(140,110,70,0.35)';
  ctx.lineWidth = 1.6;
  for (let i = 1; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + 3, y - h * 0.28 + h * 0.7 * (i / 3));
    ctx.lineTo(x + w / 2 - 3, y - h * 0.28 + h * 0.7 * (i / 3));
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(130,120,105,0.85)';
  ctx.fillRect(x - w / 2, y + h * 0.34, w, h * 0.08);
  // door with frame, knob and step; windows glow with cross frames
  ctx.fillStyle = '#54381e';
  ctx.beginPath(); ctx.roundRect(x - 11, y, 22, h * 0.42, [9, 9, 0, 0]); ctx.fill();
  ctx.fillStyle = '#7a5230';
  ctx.beginPath(); ctx.roundRect(x - 8, y + 3, 16, h * 0.4 - 3, [7, 7, 0, 0]); ctx.fill();
  ctx.strokeStyle = 'rgba(60,38,18,0.7)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x, y + 5); ctx.lineTo(x, y + h * 0.4); ctx.stroke();
  ctx.fillStyle = '#f2b33d';
  ctx.beginPath(); ctx.arc(x + 5, y + h * 0.22, 2.2, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(140,125,105,0.9)';
  ctx.fillRect(x - 14, y + h * 0.42, 28, 5);
  for (const wx of [x - w / 2 + 9, x + w / 2 - 22]) {
    const wg = ctx.createLinearGradient(wx, y - h * 0.08, wx, y - h * 0.08 + 15);
    wg.addColorStop(0, '#ffe9a8'); wg.addColorStop(1, '#f5b94e');
    ctx.fillStyle = wg;
    ctx.fillRect(wx, y - h * 0.08, 13, 15);
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 2;
    ctx.strokeRect(wx, y - h * 0.08, 13, 15);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(wx + 6.5, y - h * 0.08); ctx.lineTo(wx + 6.5, y - h * 0.08 + 15);
    ctx.moveTo(wx, y - h * 0.08 + 7.5); ctx.lineTo(wx + 13, y - h * 0.08 + 7.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,140,0.35)';
    ctx.fillRect(wx - 3, y - h * 0.08 + 15, 19, 4);
  }
  // Town style signatures — architecture names the region too.
  if (house.style === 'brinehaven') {
    // whitewash + teal shutters + striped awning + shell string
    ctx.fillStyle = '#1f7a8c';
    ctx.fillRect(x - w / 2 + 4, y - h * 0.08, 5, 15);
    ctx.fillRect(x + w / 2 - 9, y - h * 0.08, 5, 15);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f4f7f5' : '#1f7a8c';
      ctx.beginPath();
      ctx.moveTo(x - 18 + i * 8, y - 6); ctx.lineTo(x - 10 + i * 8, y - 6);
      ctx.lineTo(x - 8 + i * 8, y + 4); ctx.lineTo(x - 20 + i * 8, y + 4);
      ctx.closePath(); ctx.fill();
    }
  } else if (house.style === 'saltmere') {
    // flower boxes under both windows
    for (const wx of [x - w / 2 + 7, x + w / 2 - 24]) {
      ctx.fillStyle = '#7a5230'; ctx.fillRect(wx, y - h * 0.08 + 16, 17, 6);
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = ['#d94f3d', '#f2a7c3', '#f6d365', '#ffffff'][i];
        ctx.beginPath(); ctx.arc(wx + 3 + i * 4.4, y - h * 0.08 + 15, 2.8, 0, 6.29); ctx.fill();
      }
    }
  } else if (house.style === 'pinehollow') {
    // log walls: horizontal log ends + moss on the roof slope
    ctx.fillStyle = 'rgba(60,38,18,0.75)';
    for (let i = 0; i < 4; i++) {
      const ly = y - h * 0.2 + i * h * 0.17;
      ctx.beginPath(); ctx.arc(x - w / 2 + 4, ly, 3.6, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(x + w / 2 - 4, ly, 3.6, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = 'rgba(90,160,90,0.55)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.2, y - h * 0.52, w * 0.2, 6, -0.5, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w * 0.16, y - h * 0.44, w * 0.14, 5, 0.4, 0, 6.29); ctx.fill();
  } else if (house.style === 'frostcamp') {
    // snow-loaded roof + icicles on the eave
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 9, y - h * 0.28);
    ctx.lineTo(x, y - h * 0.28 - h * 0.52);
    ctx.lineTo(x + w / 2 + 9, y - h * 0.28);
    ctx.lineTo(x + w / 2 - 2, y - h * 0.36);
    ctx.lineTo(x, y - h * 0.28 - h * 0.38);
    ctx.lineTo(x - w / 2 + 2, y - h * 0.36);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(190,225,245,0.9)';
    for (let i = 0; i < 6; i++) {
      const ix = x - w / 2 + 6 + i * (w - 12) / 5;
      ctx.beginPath();
      ctx.moveTo(ix - 2.4, y - h * 0.27); ctx.lineTo(ix + 2.4, y - h * 0.27);
      ctx.lineTo(ix, y - h * 0.27 + 9 + (i % 3) * 4);
      ctx.closePath(); ctx.fill();
    }
  } else if (house.style === 'dunecamp') {
    // adobe: turquoise arched door surround + clay pots by the step
    ctx.strokeStyle = '#1f9e8c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(x - 15, y - 4, 30, h * 0.46, [15, 15, 0, 0]); ctx.stroke();
    for (const px of [x - w / 2 + 10, x + w / 2 - 14]) {
      ctx.fillStyle = '#b3542e';
      ctx.beginPath(); ctx.ellipse(px, y + h * 0.36, 7, 9, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#2e8b57';
      ctx.beginPath(); ctx.ellipse(px, y + h * 0.36 - 11, 5, 7, 0, 0, 6.29); ctx.fill();
    }
  }
  if (house.chimney) {
    const cx = x + w * 0.26, cy = y - h * 0.62;
    ctx.fillStyle = '#9a8a7a';
    ctx.fillRect(cx - 6, cy - 16, 12, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 3; i++) {
      const rise = ((time * 14 + house.seed * 60 + i * 17) % 52);
      ctx.globalAlpha = 0.65 - rise / 90;
      ctx.beginPath();
      ctx.arc(cx + Math.sin(time + i * 2 + house.seed * 9) * 5 + rise * 0.22, cy - 22 - rise, 6 + rise * 0.16, 0, 6.29);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export function drawTower(ctx, tower, lit, time) {
  const { x, y } = tower;
  drawShadow(ctx, x, y + 16, 52, 15);
  // tapered stone shaft with courses
  ctx.fillStyle = '#c9b18c';
  ctx.beginPath();
  ctx.moveTo(x - 34, y + 18);
  ctx.lineTo(x - 24, y - 118);
  ctx.lineTo(x + 24, y - 118);
  ctx.lineTo(x + 34, y + 18);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(120,95,60,0.35)';
  ctx.beginPath();
  ctx.moveTo(x + 6, y - 118); ctx.lineTo(x + 24, y - 118);
  ctx.lineTo(x + 34, y + 18); ctx.lineTo(x + 12, y + 18);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(110,88,55,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const yy = y - 96 + i * 26;
    const half = 26 + i * 1.8;
    ctx.beginPath(); ctx.moveTo(x - half, yy); ctx.lineTo(x + half, yy); ctx.stroke();
  }
  // door + window
  ctx.fillStyle = '#5f3f1d';
  ctx.beginPath(); ctx.roundRect(x - 10, y - 22, 20, 40, [10, 10, 0, 0]); ctx.fill();
  ctx.fillStyle = lit ? '#ffd97a' : '#4a5a63';
  ctx.beginPath(); ctx.roundRect(x - 7, y - 92, 14, 20, 7); ctx.fill();
  // battlement platform: bright top face, dark east side (pseudo-height)
  if (HORIZON.pseudoHeight) {
    ctx.fillStyle = '#8f7852';
    ctx.beginPath();
    ctx.moveTo(x + 36, y - 136); ctx.lineTo(x + 50, y - 148);
    ctx.lineTo(x + 50, y - 128); ctx.lineTo(x + 36, y - 116);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e3cda0';
    ctx.beginPath();
    ctx.moveTo(x - 36, y - 136); ctx.lineTo(x - 22, y - 148);
    ctx.lineTo(x + 50, y - 148); ctx.lineTo(x + 36, y - 136);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#b39a72';
  ctx.fillRect(x - 36, y - 136, 72, 20);
  for (let i = 0; i < 5; i++) ctx.fillRect(x - 36 + i * 16, y - 150, 10, 16);
  ctx.fillStyle = '#8f7852';
  ctx.fillRect(x - 36, y - 120, 72, 5);
  // banner pole and waving banner
  ctx.strokeStyle = '#5f3f1d'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y - 136); ctx.lineTo(x, y - 196); ctx.stroke();
  const wave = Math.sin(time * 4 + x) * 5;
  ctx.fillStyle = tower.banner;
  ctx.beginPath();
  ctx.moveTo(x, y - 196);
  ctx.quadraticCurveTo(x + 26, y - 192 + wave, x + 48, y - 184 + wave);
  ctx.quadraticCurveTo(x + 26, y - 176 + wave, x, y - 172);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath(); ctx.arc(x + 17, y - 185 + wave * 0.5, 5.5, 0, 6.29); ctx.fill();
  // beacon
  const by = y - 158;
  if (lit) {
    const flicker = 1 + Math.sin(time * 9 + x) * 0.14;
    const glow = ctx.createRadialGradient(x, by, 2, x, by, 86);
    glow.addColorStop(0, 'rgba(255,205,90,0.75)');
    glow.addColorStop(1, 'rgba(255,205,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, by, 86, 0, 6.29); ctx.fill();
    const beamAngle = time * 0.55 + x * 0.01;
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.lineTo(x + Math.cos(beamAngle) * 330, by + Math.sin(beamAngle) * 330 - 34);
    ctx.lineTo(x + Math.cos(beamAngle) * 330, by + Math.sin(beamAngle) * 330 + 34);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ff9d2e';
    ctx.beginPath(); ctx.ellipse(x, by, 11 * flicker, 17 * flicker, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.ellipse(x, by + 3, 6, 10 * flicker, 0, 0, 6.29); ctx.fill();
  } else {
    ctx.fillStyle = '#5d6b72';
    ctx.beginPath(); ctx.arc(x, by, 10, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#43525a';
    ctx.beginPath(); ctx.arc(x - 3, by - 3, 4, 0, 6.29); ctx.fill();
  }
}

export function drawLandmarkProp(ctx, lm, time) {
  const { x, y } = lm;
  if (lm.kind === 'lighthouse') {
    drawShadow(ctx, x, y + 14, 40, 12);
    for (let i = 0; i < 4; i++) {
      const w0 = 30 - i * 3.4, w1 = 30 - (i + 1) * 3.4;
      ctx.fillStyle = i % 2 ? '#f4ead6' : '#d94f3d';
      ctx.beginPath();
      ctx.moveTo(x - w0, y + 16 - i * 34);
      ctx.lineTo(x - w1, y + 16 - (i + 1) * 34);
      ctx.lineTo(x + w1, y + 16 - (i + 1) * 34);
      ctx.lineTo(x + w0, y + 16 - i * 34);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#33424c';
    ctx.fillRect(x - 20, y - 142, 40, 24);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(x - 13, y - 138, 26, 16);
    ctx.fillStyle = '#d94f3d';
    ctx.beginPath(); ctx.moveTo(x - 24, y - 142); ctx.lineTo(x, y - 168); ctx.lineTo(x + 24, y - 142); ctx.closePath(); ctx.fill();
    const a = time * 0.7;
    ctx.save(); ctx.globalAlpha = 0.15; ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.moveTo(x, y - 130);
    ctx.lineTo(x + Math.cos(a) * 380, y - 130 + Math.sin(a) * 380 - 44);
    ctx.lineTo(x + Math.cos(a) * 380, y - 130 + Math.sin(a) * 380 + 44);
    ctx.closePath(); ctx.fill(); ctx.restore();
  } else if (lm.kind === 'windmill') {
    drawShadow(ctx, x, y + 14, 44, 13);
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.moveTo(x - 30, y + 16); ctx.lineTo(x - 18, y - 96);
    ctx.lineTo(x + 18, y - 96); ctx.lineTo(x + 30, y + 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.moveTo(x - 24, y - 96); ctx.lineTo(x, y - 126); ctx.lineTo(x + 24, y - 96); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6d4a2a';
    ctx.beginPath(); ctx.roundRect(x - 9, y - 20, 18, 36, [9, 9, 0, 0]); ctx.fill();
    ctx.save();
    ctx.translate(x, y - 104);
    ctx.rotate(time * 0.65);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#f6ead2';
      ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(6, -9, 62, 18, 4); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#6d4a2a';
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, 6.29); ctx.fill();
    ctx.restore();
  } else if (lm.kind === 'giantpine') {
    drawTree(ctx, { x, y, kind: 'pine', s: 2.35, seed: 0.31, snow: false }, time);
  } else if (lm.kind === 'whalebone') {
    drawShadow(ctx, x, y + 10, 90, 16);
    ctx.strokeStyle = '#f2ead8';
    ctx.lineWidth = 11; ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const bx = x - 78 + i * 39;
      const hgt = 96 - Math.abs(i - 2) * 17;
      ctx.beginPath();
      ctx.moveTo(bx, y + 12);
      ctx.quadraticCurveTo(bx + 8, y - hgt, bx + 44, y - hgt + 26);
      ctx.stroke();
    }
    ctx.strokeStyle = '#e2d5ba'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(x - 92, y + 12); ctx.quadraticCurveTo(x, y - 4, x + 104, y + 10); ctx.stroke();
  } else if (lm.kind === 'cave') {
    drawRock(ctx, { x, y, s: 3.1, seed: 0.4, snow: false });
    ctx.fillStyle = '#1c2b33';
    ctx.beginPath(); ctx.ellipse(x, y - 12, 34, 42, 0, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 34, y - 12, 68, 24);
    drawCrystal(ctx, { x: x - 52, y: y + 16, seed: 0.2 }, time, 1.3);
    drawCrystal(ctx, { x: x + 54, y: y + 18, seed: 0.7 }, time, 1.1);
  } else if (lm.kind === 'oasis') {
    ctx.fillStyle = '#45a6c0';
    ctx.beginPath(); ctx.ellipse(x, y, 88, 46, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y, 70, 34, 0, 0.3, 2.4); ctx.stroke();
    drawTree(ctx, { x: x - 96, y: y - 8, kind: 'palm', s: 1.15, seed: 0.2 }, time);
    drawTree(ctx, { x: x + 98, y: y + 6, kind: 'palm', s: 1.3, seed: 0.6 }, time);
    drawTree(ctx, { x: x + 40, y: y - 52, kind: 'palm', s: 1.0, seed: 0.85 }, time);
  } else if (lm.kind === 'peak') {
    drawMountain(ctx, { x, y, s: 175, snow: true });
  }
}

export function drawCrystal(ctx, crystal, time, scale = 1) {
  const bob = Math.sin(time * 2.4 + crystal.seed * 17) * 4;
  const { x } = crystal;
  const y = crystal.y + bob;
  const glow = ctx.createRadialGradient(x, y - 14 * scale, 2, x, y - 14 * scale, 44 * scale);
  glow.addColorStop(0, 'rgba(140,240,230,0.55)');
  glow.addColorStop(1, 'rgba(140,240,230,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - 14 * scale, 44 * scale, 0, 6.29); ctx.fill();
  drawShadow(ctx, x, crystal.y + 8, 15 * scale, 5 * scale);
  ctx.fillStyle = '#7fe3dc';
  ctx.beginPath();
  ctx.moveTo(x, y - 40 * scale);
  ctx.lineTo(x + 13 * scale, y - 14 * scale);
  ctx.lineTo(x + 6 * scale, y + 6 * scale);
  ctx.lineTo(x - 6 * scale, y + 6 * scale);
  ctx.lineTo(x - 13 * scale, y - 14 * scale);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9fffa';
  ctx.beginPath();
  ctx.moveTo(x, y - 40 * scale);
  ctx.lineTo(x + 6 * scale, y - 14 * scale);
  ctx.lineTo(x, y + 2 * scale);
  ctx.lineTo(x - 6 * scale, y - 14 * scale);
  ctx.closePath(); ctx.fill();
}

export function drawLamp(ctx, lamp, time, dark) {
  ctx.strokeStyle = '#4a3a26'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(lamp.x, lamp.y); ctx.lineTo(lamp.x, lamp.y - 44); ctx.stroke();
  if (dark > 0.25) {
    const glow = ctx.createRadialGradient(lamp.x, lamp.y - 50, 2, lamp.x, lamp.y - 50, 62);
    glow.addColorStop(0, `rgba(255,205,90,${0.5 * dark})`);
    glow.addColorStop(1, 'rgba(255,205,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y - 50, 62, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath(); ctx.roundRect(lamp.x - 7, lamp.y - 58, 14, 17, 4); ctx.fill();
  ctx.strokeStyle = '#4a3a26'; ctx.lineWidth = 2;
  ctx.strokeRect(lamp.x - 7, lamp.y - 58, 14, 17);
}

export function drawSign(ctx, sign) {
  drawShadow(ctx, sign.x, sign.y + 4, 20, 6);
  ctx.fillStyle = '#6d4a2a';
  ctx.fillRect(sign.x - 3, sign.y - 34, 6, 38);
  ctx.fillStyle = '#a8763e';
  ctx.beginPath(); ctx.roundRect(sign.x - 30, sign.y - 58, 60, 26, 5); ctx.fill();
  ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 2;
  ctx.strokeRect(sign.x - 30, sign.y - 58, 60, 26);
  ctx.fillStyle = '#fff7e6';
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?  →', sign.x, sign.y - 44);
}

// Minecraft-style blocky person, front view (zhi: reference
// Minecraft character modelling). Classic 32-pixel-unit build at
// 2.75 units/px = 88 tall: head 8x8, torso 8x12, arms/legs 4x12,
// pixel face, pixel clothing, hair/hat overlay layer slightly
// larger than the head. Same proportions as the 3D buildPerson,
// so dialogue portraits match the character in the world.
function shadeHex(hex, t) {
  if (!hex || hex[0] !== '#') return hex;
  const n = parseInt(hex.slice(1), 16);
  const m = (v) => Math.max(0, Math.min(255, Math.round(v + (t > 0 ? (255 - v) * t : v * t))));
  return `rgb(${m(n >> 16 & 255)},${m(n >> 8 & 255)},${m(n & 255)})`;
}

function drawPersonBody(ctx, opts) {
  const { x, y, facing, phase, moving, coat, hat } = opts;
  const look = opts.look || {};
  const skin = look.skin || opts.skin || '#E8B48C';
  const hair = look.hair || '#5d4028';
  const trim = look.trim || '#D8A94E';
  const U = 2.75;                       // one Minecraft pixel
  const bob = moving ? Math.abs(Math.sin(phase)) * 2 : 0;
  const swing = moving ? Math.sin(phase) : 0;
  if (!opts.noShadow) drawShadow(ctx, x, y + 4, 19, 7);
  ctx.save();
  ctx.translate(x, y - bob);
  const b = 0.96 + ((look.build || 1) - 1) * 0.35; // subtle size variety, proportions intact
  ctx.scale(facing * b, b);
  // Pixel rect helper: (lx, lz) = left edge / height above feet, in px.
  const R = (lx, lz, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(lx * U, -(lz + h) * U, w * U, h * U);
  };
  const pants = look.pants || shadeHex(coat, -0.45);

  // ---- Legs 4x12: pants 9px + boots 3px, alternate lift walking.
  for (const side of [1, -1]) {
    const lift = moving ? Math.max(0, side * swing) * 1.6 : 0;
    const lx = side > 0 ? 0 : -4;
    R(lx, 3 + lift, 4, 9, pants);
    R(lx, lift, 4, 3, '#3A2C22');
    R(lx, lift, 4, 1, '#241A12');                       // sole row
    R(lx + 3, 3 + lift, 1, 9, 'rgba(0,0,0,0.18)');     // side shade
  }
  // ---- Torso 8x12 (12..24px) + overlay + pixel clothing.
  const sil = look.silhouette;
  R(-4, 12, 8, 12, coat);
  R(3, 12, 1, 12, 'rgba(0,0,0,0.16)');                 // side shade column
  if (sil === 'robe' || sil === 'dress') {
    R(-4.8, 7.5, 9.6, 7.5, coat);                      // skirt overlay
    R(-4.8, 7.5, 9.6, 1, trim);                        // hem row
    R(3.8, 7.5, 1, 7.5, 'rgba(0,0,0,0.16)');
  } else if (sil === 'cloak') {
    R(-5.4, 6, 1.6, 17, shadeHex(coat, -0.25));         // cloak side panels
    R(3.8, 6, 1.6, 17, shadeHex(coat, -0.25));
    R(-4.4, 21.5, 8.8, 2.5, shadeHex(coat, -0.25));     // shoulder cape
  } else if (sil === 'parka' || sil === 'broad') {
    R(-4.6, 12.5, 9.2, 11, coat);                      // puffy overlay
    R(3.6, 12.5, 1, 11, 'rgba(0,0,0,0.16)');
    if (sil === 'parka') R(-4.6, 12.5, 9.2, 1.4, '#FFFFFF');
  } else {
    R(-4.35, 12.5, 8.7, 7, shadeHex(coat, -0.18));      // jacket overlay
    R(3.35, 12.5, 1, 7, 'rgba(0,0,0,0.14)');
  }
  R(-4, 22.8, 8, 1.2, trim);                           // collar row
  R(-1, 21.4, 2, 1.4, skin);                           // neckline
  R(-0.5, 14.5, 1, 6.5, shadeHex(coat, -0.3));          // placket
  for (const bz of [19.5, 17.5, 15.5]) R(-0.5, bz, 1, 1, trim); // buttons
  R(-4, 12.6, 8, 1.6, '#3A2C22');                      // belt
  R(-1, 12.6, 2, 1.6, '#F2B33D');                      // buckle
  if (sil === 'vest') { R(-3.8, 14.5, 2.4, 8.5, trim); R(1.4, 14.5, 2.4, 8.5, trim); }
  if (sil === 'wrap') for (let i = 0; i < 6; i++) R(-3.8 + i * 1.2, 20.5 - i * 1.1, 1.6, 1.6, trim);
  if (look.apron) {
    R(-2.8, 13, 5.6, 9, look.apron);
    R(-1.7, 15, 3.4, 2.4, shadeHex(look.apron, 0.25));  // pocket
    R(-2.8, 21.6, 5.6, 1, shadeHex(look.apron, -0.2));
  }
  if (hat === 'surveyor') {                             // backpack straps + map roll
    R(-3.1, 15, 1.4, 7.5, '#5A3A20');
    R(1.7, 15, 1.4, 7.5, '#5A3A20');
    R(3.4, 22.5, 2.4, 4.5, '#F6EAD2');
  }
  R(-4.4, 23.2, 8.8, 1.6, trim);                       // scarf ring
  R(2.6, 16.5, 2.2, 6.5, trim);                        // scarf tail (front side)

  // ---- Arms 4x12 at the torso sides: sleeve 8, cuff 1, hand 3.
  // Slight shoulder rotation while walking (front view sway).
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(side * 6 * U, -24 * U);
    ctx.rotate(side * (moving ? swing * 0.16 : 0.03));
    const lx = side > 0 ? -2 : -2;
    R(lx, -8, 4, 8, coat);
    R(lx + 3, -8, 1, 8, 'rgba(0,0,0,0.16)');
    R(lx, -9, 4, 1, trim);
    R(lx, -12, 4, 3, skin);
    ctx.restore();
  }

  // ---- Head 8x8 (24..32px) + pixel face.
  R(-4, 24, 8, 8, skin);
  R(3, 24, 1, 8, 'rgba(0,0,0,0.10)');
  for (const side of [1, -1]) {
    R(side > 0 ? 2 : -3, 27.6, 1, 1.4, '#FFFFFF');     // eye white
    R(side > 0 ? 1 : -2, 27.6, 1, 1.4, look.eye || '#3B2A1E'); // iris
    R(side > 0 ? 0.9 : -3.1, 29.3, 2.2, 0.8, hair);    // brow
    R(side > 0 ? 2.85 : -3.95, 26.2, 1.1, 1.1, 'rgba(220,120,90,0.5)'); // cheek
  }
  R(-0.6, 26.3, 1.2, 1.3, shadeHex(skin, -0.18));       // nose
  R(-1.1, 25.1, 2.2, 0.9, '#9A5A48');                   // mouth
  if (look.beard) {
    R(-3.8, 24, 7.6, 1.6, look.beard);
    R(-4, 25.4, 1.4, 2.6, look.beard);
    R(2.6, 25.4, 1.4, 2.6, look.beard);
    R(-1.7, 25.9, 3.4, 0.8, look.beard);
  }
  if (look.glasses) {
    for (const side of [1, -1]) {
      const gx = side > 0 ? 0.4 : -3.6;
      R(gx, 29.2, 3.2, 0.55, '#241A12');
      R(gx, 27.1, 3.2, 0.55, '#241A12');
      R(gx, 27.1, 0.55, 2.6, '#241A12');
      R(gx + 2.65, 27.1, 0.55, 2.6, '#241A12');
    }
    R(-0.7, 28.4, 1.4, 0.55, '#241A12');
  }

  // ---- Hair overlay (hat layer): cap + side panels per style.
  const cap = (drop = 2.4) => R(-4.35, 32 - drop, 8.7, drop + 0.35, hair);
  const fringe = (rows) => { for (const [lx, w] of rows) R(lx, 30.2, w, 1.8, hair); };
  const style = look.hairStyle;
  if (style === 'bald') {
    R(-2.8, 30.6, 2.4, 1, shadeHex(skin, 0.3));
  } else if (style === 'mohawk') {
    R(-1.1, 31.4, 2.2, 2.6, hair);
  } else if (style === 'curly') {
    cap(2.8);
    for (const lx of [-4.4, -1.4, 1.8]) R(lx, 31.6, 2.8, 1.8, hair);
    R(-4.5, 28.6, 1.2, 3.4, hair); R(3.3, 28.6, 1.2, 3.4, hair);
    fringe([[-4, 2], [-0.8, 2.4], [2.2, 1.8]]);
  } else if (style === 'bob' || style === 'long') {
    cap(2.2);
    const len = style === 'long' ? 11 : 7.5;
    R(-4.7, 32 - len, 1.5, len, hair);
    R(3.2, 32 - len, 1.5, len, hair);
    fringe([[-4.2, 3.2], [0.2, 3.6]]);
  } else if (style === 'ponytail') {
    cap(2.4);
    R(-5.6, 21.5, 2.2, 10.5, hair);                     // tail beside the body
    R(-5.8, 31.2, 2.6, 2.2, trim);
    fringe([[-4.2, 2.6], [0.6, 3]]);
  } else if (style === 'braid') {
    cap(2.4);
    for (let i = 0; i < 4; i++)
      R(3.9, 28.6 - i * 2.6, 1.9, 2.7, i % 2 ? shadeHex(hair, 0.16) : hair);
    R(3.8, 17.6, 2.1, 1.4, trim);
    fringe([[-4, 3.4], [0.8, 2.8]]);
  } else if (style === 'bun') {
    cap(2.4);
    R(-2.1, 32.2, 4.2, 3.4, hair);                      // topknot cube
    R(-2.25, 32.2, 4.5, 1, trim);
    fringe([[-4.2, 2.8], [0.8, 3.2]]);
  } else { // short / default
    cap(2.6);
    R(-4.45, 27.4, 1.1, 2.4, hair);
    R(3.35, 27.4, 1.1, 2.4, hair);
    fringe([[-4.2, 3], [0.8, 3.4]]);
  }

  // ---- Hat overlay, blocky per job.
  if (hat === 'knit') {
    R(-4.45, 30.2, 8.9, 2.4, trim);
    R(-4.65, 29.6, 9.3, 1.1, shadeHex(trim, -0.18));
    R(-1.5, 32.6, 3, 2.4, '#F1EBDD');
  } else if (hat === 'hood' || hat === 'furhood') {
    const hoodCol = hat === 'furhood' ? coat : shadeHex(coat, -0.2);
    R(-4.8, 30.4, 9.6, 2.6, hoodCol);
    R(-5.1, 23.6, 1.5, 7.4, hoodCol);
    R(3.6, 23.6, 1.5, 7.4, hoodCol);
    if (hat === 'furhood') {
      R(-5.1, 23.6, 0.8, 7.4, '#FFFFFF');
      R(4.3, 23.6, 0.8, 7.4, '#FFFFFF');
      R(-4.8, 30.2, 9.6, 1.2, '#FFFFFF');
    }
  } else if (hat === 'straw' || hat === 'souwester') {
    const hatCol = hat === 'straw' ? '#E3C878' : '#F2B33D';
    R(-6.75, 30.3, 13.5, 0.8, hatCol);                  // flat brim
    R(-4.3, 31.1, 8.6, 2.6, hatCol);
    R(-4.45, 31.1, 8.9, 1, trim);
  } else if (hat === 'scarf') {
    R(-4.45, 29.9, 8.9, 2.8, trim);
    R(-5.5, 22.5, 1.8, 8, trim);
    R(4.1, 25.6, 0.9, 1.6, '#F2B33D');
  } else if (hat === 'mushroom') {
    R(-6.25, 30.4, 12.5, 2.2, '#D94F3D');
    R(-4.25, 32.6, 8.5, 1.8, '#C23E2E');
    for (const lx of [-4.4, -0.5, 3.2]) R(lx, 31.2, 2, 1.2, '#FFFFFF');
  } else if (hat === 'flatcap') {
    R(-4.6, 30.6, 9.2, 2, '#6D4A2A');
    R(-3.5, 30.1, 7, 0.8, '#5A3A20');
  } else if (hat === 'sailor') {
    R(-4.6, 30.8, 9.2, 2.2, '#F4F7F5');
    R(-4.7, 30.2, 9.4, 1.1, trim);
  } else if (hat === 'headlamp') {
    R(-4.45, 29.9, 8.9, 1.7, '#4A4A52');
    R(-1.5, 29.7, 3, 2.6, '#FFE27A');
  } else if (hat === 'topknot') {
    R(-3.6, 33.6, 7.2, 1, '#F2B33D');                   // gold hairpin
    R(-4.95, 33.6, 1.7, 1.7, '#D94F3D');               // pin bead
  } else if (hat === 'surveyor') {
    R(-6.5, 30.3, 13, 0.8, '#8A5A33');
    R(-4.3, 31.1, 8.6, 3, '#8A5A33');
    R(-4.45, 31.1, 8.9, 1.1, '#EF6F53');
  }

  // Job prop in the right hand, oversized so the trade reads.
  const hx = 17, hy = -36;
  ctx.save(); ctx.translate(hx, hy); ctx.scale(1.25, 1.25); ctx.translate(-hx, -hy);
  ctx.lineCap = 'round';
  if (look.prop === 'shovel') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hx - 2, hy - 18); ctx.lineTo(hx + 8, hy + 12); ctx.stroke();
    ctx.fillStyle = '#8d99a4';
    ctx.beginPath(); ctx.ellipse(hx + 11, hy + 17, 7, 9, 0.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#B38C50'; // brass gear at the collar
    ctx.beginPath(); ctx.arc(0, -58, 4.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = coat;
    ctx.beginPath(); ctx.arc(0, -58, 2, 0, 6.29); ctx.fill();
  } else if (look.prop === 'watch') {
    ctx.strokeStyle = '#D3A34F'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-3, -62); ctx.quadraticCurveTo(5, -48, hx - 2, hy + 2); ctx.stroke();
    ctx.fillStyle = '#D3A34F';
    ctx.beginPath(); ctx.arc(hx, hy + 8, 7, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#F4EEDC';
    ctx.beginPath(); ctx.arc(hx, hy + 8, 5, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#574435'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(hx, hy + 8); ctx.lineTo(hx, hy + 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx, hy + 8); ctx.lineTo(hx + 3, hy + 9); ctx.stroke();
  } else if (look.prop === 'wrench') {
    ctx.strokeStyle = '#8d99a4'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(hx - 4, hy + 12); ctx.lineTo(hx + 10, hy - 12); ctx.stroke();
    ctx.beginPath(); ctx.arc(hx + 13, hy - 16, 7, Math.PI * 0.7, Math.PI * 2.1); ctx.stroke();
  } else if (look.prop === 'key') {
    ctx.strokeStyle = '#AD8951'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(hx + 2, hy + 2, 6, 0, 6.29); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 6, hy + 6); ctx.lineTo(hx + 16, hy + 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 13, hy + 13); ctx.lineTo(hx + 18, hy + 10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx + 16, hy + 16); ctx.lineTo(hx + 21, hy + 13); ctx.stroke();
  } else if (look.prop === 'staff') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hx + 3, -78); ctx.lineTo(hx + 6, 0); ctx.stroke();
    ctx.fillStyle = '#7fe3dc';
    ctx.beginPath(); ctx.arc(hx + 3, -82, 5.5, 0, 6.29); ctx.fill();
  } else if (look.prop === 'hammer') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 13, hy - 15); ctx.stroke();
    ctx.fillStyle = '#8d99a4';
    ctx.save(); ctx.translate(hx + 15, hy - 17); ctx.rotate(0.7);
    ctx.fillRect(-9, -5, 18, 10); ctx.restore();
  } else if (look.prop === 'rod') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(hx - 6, hy + 8);
    ctx.quadraticCurveTo(hx + 18, hy - 34, hx + 40, hy - 52); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(hx + 40, hy - 52); ctx.lineTo(hx + 40, hy - 30); ctx.stroke();
    ctx.fillStyle = '#d94f3d';
    ctx.beginPath(); ctx.arc(hx + 40, hy - 28, 3, 0, 6.29); ctx.fill();
  } else if (look.prop === 'lantern') {
    ctx.strokeStyle = '#4a3a26'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 4, hy + 8); ctx.stroke();
    ctx.fillStyle = '#ffd97a';
    ctx.beginPath(); ctx.roundRect(hx - 3, hy + 8, 14, 17, 4); ctx.fill();
    ctx.strokeRect(hx - 3, hy + 8, 14, 17);
  } else if (look.prop === 'bow') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(hx + 4, hy - 14, 24, Math.PI * 0.62, Math.PI * 1.38); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(hx + 4 + Math.cos(Math.PI * 0.62) * 24, hy - 14 + Math.sin(Math.PI * 0.62) * 24);
    ctx.lineTo(hx + 4 + Math.cos(Math.PI * 1.38) * 24, hy - 14 + Math.sin(Math.PI * 1.38) * 24);
    ctx.stroke();
    ctx.fillStyle = '#8a6238'; // quiver on the back
    ctx.save(); ctx.translate(-15, -52); ctx.rotate(0.4); ctx.fillRect(-4, -12, 8, 24); ctx.restore();
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-18, -62); ctx.lineTo(-21, -72); ctx.stroke();
  } else if (look.prop === 'basket') {
    ctx.fillStyle = '#b07f4c';
    ctx.beginPath();
    ctx.moveTo(hx - 9, hy + 2); ctx.lineTo(hx + 11, hy + 2);
    ctx.lineTo(hx + 7, hy + 16); ctx.lineTo(hx - 5, hy + 16);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(hx + 1, hy + 2, 9, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#d94f3d';
    ctx.beginPath(); ctx.ellipse(hx - 2, hy, 5.4, 3.6, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#f2a7c3';
    ctx.beginPath(); ctx.ellipse(hx + 6, hy + 1, 4.4, 3, 0, Math.PI, 0); ctx.fill();
  } else if (look.prop === 'pick') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hx - 4, hy + 10); ctx.lineTo(hx + 12, hy - 16); ctx.stroke();
    ctx.strokeStyle = '#8d99a4'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.arc(hx + 12, hy - 10, 13, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  } else if (look.prop === 'satchel') {
    ctx.fillStyle = '#7a4a2a';
    ctx.beginPath(); ctx.roundRect(hx - 4, hy - 2, 19, 16, 4); ctx.fill();
    ctx.fillStyle = '#f2b33d'; ctx.fillRect(hx + 3, hy + 3, 5, 5);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-9, -62); ctx.lineTo(hx + 2, hy); ctx.stroke();
  } else if (look.prop === 'scroll') {
    ctx.fillStyle = '#f6ead2';
    ctx.save(); ctx.translate(hx + 4, hy - 4); ctx.rotate(0.5);
    ctx.fillRect(-4, -14, 8, 24);
    ctx.fillStyle = '#d94f3d'; ctx.fillRect(-4, -3, 8, 4);
    ctx.restore();
  } else if (look.prop === 'flower') {
    ctx.strokeStyle = '#3f7a3a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(hx, hy + 10); ctx.lineTo(hx + 8, hy - 14); ctx.stroke();
    ctx.fillStyle = '#e86a9a';
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.29; ctx.beginPath(); ctx.arc(hx + 8 + Math.cos(a) * 6, hy - 18 + Math.sin(a) * 6, 5, 0, 6.29); ctx.fill(); }
    ctx.fillStyle = '#f6d365'; ctx.beginPath(); ctx.arc(hx + 8, hy - 18, 4, 0, 6.29); ctx.fill();
  } else if (look.prop === 'ledger') {
    ctx.fillStyle = '#5d4028'; ctx.save(); ctx.translate(hx + 4, hy); ctx.rotate(0.25);
    ctx.fillRect(-9, -12, 18, 24); ctx.fillStyle = '#f6ead2'; ctx.fillRect(-6, -9, 12, 18);
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-4, -5 + i * 4); ctx.lineTo(4, -5 + i * 4); ctx.stroke(); }
    ctx.restore();
  } else if (look.prop === 'bell') {
    ctx.fillStyle = '#d8a94e';
    ctx.beginPath(); ctx.moveTo(hx - 2, hy - 14); ctx.quadraticCurveTo(hx + 12, hy - 14, hx + 13, hy + 6);
    ctx.lineTo(hx - 3, hy + 6); ctx.closePath(); ctx.fill();
    ctx.fillRect(hx - 5, hy + 6, 20, 4);
    ctx.beginPath(); ctx.arc(hx + 5, hy + 14, 3.6, 0, 6.29); ctx.fill();
  } else if (look.prop === 'net') {
    ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(hx - 8 + i * 6, hy - 8); ctx.lineTo(hx - 12 + i * 6, hy + 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hx - 10, hy - 6 + i * 6); ctx.lineTo(hx + 16, hy - 10 + i * 6); ctx.stroke();
    }
    ctx.fillStyle = '#d94f3d';
    for (const fx of [-8, 2, 12]) { ctx.beginPath(); ctx.arc(hx + fx, hy - 10, 3, 0, 6.29); ctx.fill(); }
  } else if (look.prop === 'axe') {
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(hx - 4, hy + 14); ctx.lineTo(hx + 12, hy - 18); ctx.stroke();
    ctx.fillStyle = '#8d99a4';
    ctx.beginPath(); ctx.moveTo(hx + 8, hy - 22); ctx.quadraticCurveTo(hx + 24, hy - 16, hx + 20, hy - 2);
    ctx.lineTo(hx + 10, hy - 6); ctx.closePath(); ctx.fill();
  } else if (look.prop === 'rope') {
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 4;
    for (const r of [11, 7.5, 4]) { ctx.beginPath(); ctx.arc(hx + 4, hy + 2, r, 0, 6.29); ctx.stroke(); }
  } else if (look.prop === 'crystal') {
    ctx.fillStyle = '#7fe3dc';
    ctx.beginPath(); ctx.moveTo(hx + 4, hy - 22); ctx.lineTo(hx + 13, hy - 4);
    ctx.lineTo(hx + 7, hy + 12); ctx.lineTo(hx - 2, hy - 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.moveTo(hx + 4, hy - 22); ctx.lineTo(hx + 8, hy - 4); ctx.lineTo(hx + 2, hy - 4); ctx.closePath(); ctx.fill();
  } else if (look.prop === 'scales') {
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(hx + 4, hy - 20); ctx.lineTo(hx + 4, hy + 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 14, hy - 16); ctx.lineTo(hx + 22, hy - 16); ctx.stroke();
    ctx.fillStyle = '#d8a94e';
    for (const px of [hx - 14, hx + 22]) {
      ctx.beginPath(); ctx.ellipse(px, hy - 2, 9, 4, 0, 0, Math.PI); ctx.fill();
      ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(px, hy - 16); ctx.lineTo(px - 8, hy - 3); ctx.moveTo(px, hy - 16); ctx.lineTo(px + 8, hy - 3); ctx.stroke();
    }
  } else if (look.prop === 'telescope') {
    ctx.save(); ctx.translate(hx + 2, hy - 6); ctx.rotate(-0.6);
    ctx.fillStyle = '#8a6238'; ctx.fillRect(-16, -4, 26, 8);
    ctx.fillStyle = '#d8a94e'; ctx.fillRect(10, -5, 9, 10);
    ctx.fillStyle = '#7fe3dc'; ctx.fillRect(18, -4, 3, 8);
    ctx.restore();
  }
  ctx.restore(); // prop oversize
  ctx.restore();
}

export function drawSurveyor(ctx, player, time) {
  drawPersonBody(ctx, {
    x: player.x, y: player.y, facing: player.facing,
    phase: player.phase, moving: player.moving,
    coat: '#1f7a72', skin: '#f2c49b', hat: 'surveyor',
  });
  void time;
}

// Visual-novel dialogue portrait: the same person renderer, scaled up
// and standing still, so the face in the dialogue box is the exact
// character standing in the world (hat, hair, prop and all).
// (x, y) is the feet point; facing 1 looks right, -1 looks left.
export function drawPortrait(ctx, opts) {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale || 1.5, opts.scale || 1.5);
  drawPersonBody(ctx, {
    x: 0, y: 0, facing: opts.facing || 1, phase: 0.6, moving: false,
    coat: opts.coat, skin: opts.skin, hat: opts.hat, look: opts.look || {},
    noShadow: true,
  });
  ctx.restore();
}

export function drawNpc(ctx, npc) {
  drawPersonBody(ctx, {
    x: npc.x, y: npc.y, facing: npc.facing,
    phase: npc.phase, moving: !!npc.moving,
    coat: npc.color, hat: npc.look ? npc.look.hat : 'hair',
    look: npc.look || {},
  });
}

export function drawBeast(ctx, beast, rider, time) {
  const { x, y, facing } = beast;
  const gallop = rider ? Math.sin(beast.phase) : 0;
  const bob = rider ? Math.abs(Math.sin(beast.phase)) * 5 : Math.sin(time * 1.6) * 1.6;
  drawShadow(ctx, x, y + 8, 62, 16);
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(facing, 1);
  // legs
  ctx.strokeStyle = '#6e5136';
  ctx.lineWidth = 13; ctx.lineCap = 'round';
  const legSwing = rider ? gallop * 22 : 0;
  ctx.beginPath(); ctx.moveTo(-38, -26); ctx.lineTo(-42 - legSwing, 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-24, -24); ctx.lineTo(-20 + legSwing, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(34, -26); ctx.lineTo(38 + legSwing, 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(48, -24); ctx.lineTo(44 - legSwing, 6); ctx.stroke();
  // shaggy body
  ctx.fillStyle = '#8a6a45';
  ctx.beginPath();
  ctx.ellipse(2, -52, 64, 34, 0, 0, 6.29);
  ctx.fill();
  ctx.fillStyle = '#77572f';
  for (let i = 0; i < 9; i++) {
    const fx = -52 + i * 13;
    ctx.beginPath();
    ctx.moveTo(fx, -34);
    ctx.lineTo(fx + 7, -16 - (i % 3) * 4);
    ctx.lineTo(fx + 14, -34);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,240,210,0.35)';
  ctx.beginPath(); ctx.ellipse(-8, -70, 40, 16, -0.12, 0, 6.29); ctx.fill();
  // tail
  ctx.strokeStyle = '#6e5136'; ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-62, -62);
  ctx.quadraticCurveTo(-86, -48 + Math.sin(time * 3) * 7, -82, -22);
  ctx.stroke();
  // head with horns and a kind eye
  ctx.fillStyle = '#96754e';
  ctx.beginPath(); ctx.ellipse(66, -66, 27, 22, 0.25, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#b08a5c';
  ctx.beginPath(); ctx.ellipse(86, -54, 16, 12, 0.2, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5d4028';
  ctx.beginPath(); ctx.arc(94, -57, 3.4, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(64, -72, 4.2, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(65.5, -73.5, 1.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(52, -84, 17, Math.PI * 0.7, Math.PI * 1.75); ctx.stroke();
  ctx.beginPath(); ctx.arc(76, -86, 15, Math.PI * 1.05, Math.PI * 2.0); ctx.stroke();
  ctx.fillStyle = '#6e5136';
  ctx.beginPath(); ctx.ellipse(44, -62, 8, 13, 0.5, 0, 6.29); ctx.fill();
  // saddle blanket, saddle and survey packs
  ctx.fillStyle = '#c8452c';
  ctx.beginPath(); ctx.roundRect(-26, -92, 56, 30, 7); ctx.fill();
  ctx.fillStyle = '#f2b33d';
  ctx.fillRect(-26, -70, 56, 6);
  ctx.fillStyle = '#6d4a2a';
  ctx.beginPath(); ctx.roundRect(-16, -100, 38, 15, 6); ctx.fill();
  ctx.fillStyle = '#7a4a2a';
  ctx.beginPath(); ctx.roundRect(-48, -84, 20, 26, 5); ctx.fill();
  ctx.fillStyle = '#f6ead2';
  ctx.save(); ctx.translate(-40, -88); ctx.rotate(-0.4); ctx.fillRect(-3, -15, 6, 18); ctx.restore();
  ctx.restore();
  if (rider) {
    drawPersonBody(ctx, {
      x: x - 2 * facing, y: y - 78 - bob, facing,
      phase: beast.phase, moving: false,
      coat: '#1f7a72', skin: '#f2c49b', hat: 'surveyor',
    });
  }
}

export function drawBoat(ctx, boat, rider, time) {
  const { x, y, facing } = boat;
  const bob = Math.sin(time * 2 + boat.phase) * 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(x - facing * (30 + i * 22), y + 16, 26 + i * 14, 8 + i * 3, 0, 0, 6.29);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(facing, 1);
  ctx.fillStyle = '#8a5a33';
  ctx.beginPath();
  ctx.moveTo(-58, -8);
  ctx.quadraticCurveTo(-44, 20, 0, 24);
  ctx.quadraticCurveTo(48, 20, 64, -14);
  ctx.lineTo(48, -16);
  ctx.quadraticCurveTo(0, -4, -44, -14);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8763e';
  ctx.fillRect(-52, -16, 112, 8);
  ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(2, -118); ctx.stroke();
  const billow = Math.sin(time * 2.2) * 6;
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath();
  ctx.moveTo(6, -114);
  ctx.quadraticCurveTo(52 + billow, -78, 44, -30);
  ctx.lineTo(6, -30);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#d9c49c'; ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#f2b33d';
  ctx.beginPath(); ctx.arc(24, -72, 11, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#ef6f53'; ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(24 + Math.cos(a) * 14, -72 + Math.sin(a) * 14);
    ctx.lineTo(24 + Math.cos(a) * 19, -72 + Math.sin(a) * 19);
    ctx.stroke();
  }
  ctx.fillStyle = '#ef6f53';
  ctx.beginPath();
  ctx.moveTo(2, -118);
  ctx.quadraticCurveTo(20, -114 + Math.sin(time * 5) * 3, 34, -108);
  ctx.quadraticCurveTo(18, -104, 2, -104);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  if (rider) {
    drawPersonBody(ctx, {
      x: x - 26 * facing, y: y - 6 + bob, facing,
      phase: boat.phase, moving: false,
      coat: '#1f7a72', skin: '#f2c49b', hat: 'surveyor',
    });
  }
}

export function drawAnimal(ctx, animal, time) {
  const { x, y, facing, kind } = animal;
  const bob = animal.moving ? Math.abs(Math.sin(animal.phase)) * 3 : 0;
  if (kind === 'gull') {
    const flyY = y - 66 + Math.sin(time * 2.4 + animal.phase) * 8;
    drawShadow(ctx, x, y + 6, 15, 5);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    const flap = Math.sin(time * 9 + animal.phase * 3) * 12;
    ctx.beginPath();
    ctx.moveTo(x - 24, flyY - flap);
    ctx.quadraticCurveTo(x - 8, flyY + 4, x, flyY);
    ctx.quadraticCurveTo(x + 8, flyY + 4, x + 24, flyY - flap);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(x, flyY + 2, 12, 6, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f2b33d';
    ctx.beginPath(); ctx.moveTo(x + 11 * facing, flyY); ctx.lineTo(x + 19 * facing, flyY + 2); ctx.lineTo(x + 11 * facing, flyY + 4); ctx.closePath(); ctx.fill();
    return;
  }
  drawShadow(ctx, x, y + 4, 24, 8);
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(facing, 1);
  const colors = { deer: '#b07a4a', goat: '#e8e2d4', sheep: '#f4f0e4', fox: '#d97b2f' };
  const body = colors[kind] || '#b07a4a';
  ctx.strokeStyle = kind === 'sheep' ? '#8a7a68' : body;
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  const swing = animal.moving ? Math.sin(animal.phase) * 8 : 0;
  ctx.beginPath(); ctx.moveTo(-14, -16); ctx.lineTo(-15 - swing, 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(14, -16); ctx.lineTo(15 + swing, 2); ctx.stroke();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, -26, kind === 'fox' ? 26 : 24, 15, 0, 0, 6.29); ctx.fill();
  if (kind === 'sheep') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.arc(-16 + i * 7, -34 + (i % 2) * 7, 9, 0, 6.29); ctx.fill();
    }
  }
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(26, -38, 11, 9, 0.3, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2c2c34';
  ctx.beginPath(); ctx.arc(29, -40, 2, 0, 6.29); ctx.fill();
  if (kind === 'deer') {
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(22, -46); ctx.lineTo(16, -62);
    ctx.moveTo(19, -54); ctx.lineTo(10, -58);
    ctx.moveTo(28, -47); ctx.lineTo(30, -64);
    ctx.moveTo(29, -56); ctx.lineTo(38, -60);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-8, -30, 3.4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(4, -24, 3, 0, 6.29); ctx.fill();
  }
  if (kind === 'goat') {
    ctx.strokeStyle = '#c9bda6'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(22, -46, 9, Math.PI * 0.8, Math.PI * 1.9); ctx.stroke();
  }
  if (kind === 'fox') {
    ctx.fillStyle = '#d97b2f';
    ctx.beginPath();
    ctx.moveTo(-24, -30);
    ctx.quadraticCurveTo(-48, -36, -52, -18);
    ctx.quadraticCurveTo(-38, -12, -24, -18);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-50, -20, 6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#b35f1f';
    ctx.beginPath(); ctx.moveTo(20, -46); ctx.lineTo(24, -58); ctx.lineTo(28, -46); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

export function drawBurst(ctx, burst) {
  const t = burst.t / 1.6;
  ctx.save();
  ctx.globalAlpha = clamp(1 - t, 0, 1);
  ctx.strokeStyle = burst.color;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(burst.x, burst.y, 24 + t * 130, 0, 6.29); ctx.stroke();
  ctx.fillStyle = '#ffe27a';
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + t * 1.5;
    const r = 30 + t * 150;
    ctx.beginPath();
    ctx.arc(burst.x + Math.cos(a) * r, burst.y + Math.sin(a) * r * 0.7, 5 - t * 2.4, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
}
