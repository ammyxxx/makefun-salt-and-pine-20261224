// The surveyor's chart: a corner minimap that always matches the world
// (same biome function, same roads) and the full parchment map on M.
import { WORLD, TOWNS, TOWERS, LANDMARKS, ROADS, RIVER, biomeAt } from './world-gen.js';
import { currentObjective, surveyPercent } from './quests.js';
import { FONT_TITLE, FONT_BODY, PALETTE } from './config.js';

const MAP_COLORS = {
  ocean: '#233F4B', lake: '#2E6B7E', river: '#2E6B7E', beach: '#D9C69C',
  shore: '#B6A98B', grass: '#6FA653', meadow: '#82B85E', forest: '#2E5C40',
  desert: '#DDBB82', snow: '#EDF2F0',
};

function paintContinent(ctx, x, y, w, h, step) {
  const sx = w / WORLD.w, sy = h / WORLD.h;
  for (let wy = 0; wy < WORLD.h; wy += step) {
    for (let wx = 0; wx < WORLD.w; wx += step) {
      ctx.fillStyle = MAP_COLORS[biomeAt(wx + step / 2, wy + step / 2)] || '#79b657';
      ctx.fillRect(x + wx * sx, y + wy * sy, step * sx + 1, step * sy + 1);
    }
  }
  const line = (pts, width, style) => {
    ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const cx = x + px * sx, cy = y + py * sy;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
  };
  line(RIVER, Math.max(3, w * 0.012), '#3d9db8');
  for (const road of ROADS) line(road, Math.max(2, w * 0.007), '#dec084');
  return { sx, sy };
}

function towerMarker(ctx, cx, cy, lit, r) {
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

function playerArrow(ctx, cx, cy, facing, r) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#ef6f53';
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(r * facing, 0);
  ctx.lineTo(-r * 0.8 * facing, -r * 0.75);
  ctx.lineTo(-r * 0.8 * facing, r * 0.75);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export function drawMinimap(ctx, state, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = PALETTE.panel;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x - 6, y - 6, w + 12, h + 12, 14); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.clip();
  const { sx, sy } = paintContinent(ctx, x, y, w, h, 34);
  // route to the current objective
  const obj = currentObjective(state);
  ctx.strokeStyle = '#f2b33d'; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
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
  playerArrow(ctx, x + state.player.x * sx, y + state.player.y * sy, state.player.facing, 9);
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
  ctx.fillStyle = PALETTE.parchment;
  ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(x - 22, y - 66, mw + 300, mh + 104, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold 34px ${FONT_TITLE}`;
  ctx.textAlign = 'left';
  ctx.fillText('THE CONTINENT OF SALT & PINE', x - 2, y - 26);
  ctx.font = `bold 17px ${FONT_BODY}`;
  ctx.fillStyle = '#7a5a30';
  const lit2 = String(state.quest.litTowers.size).padStart(2, '0');
  ctx.fillText(`Surveyed ${surveyPercent(state)}%  ·  Towers lit ${lit2}/05  ·  Landmarks ${state.quest.discovered.size}/8  ·  Crystals ${state.quest.crystals}/24  ·  Beam network (T) joins lit towers`, x, y + mh + 32);

  ctx.beginPath(); ctx.roundRect(x, y, mw, mh, 10); ctx.clip();
  const { sx, sy } = paintContinent(ctx, x, y, mw, mh, 22);
  const obj = currentObjective(state);
  ctx.strokeStyle = '#c8452c'; ctx.lineWidth = 4; ctx.setLineDash([11, 9]);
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
  ctx.restore();

  ctx.save();
  ctx.font = `bold 16px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  for (const town of TOWNS) {
    const cx = x + town.x * sx + (town.id === 'dunecamp' ? -34 : 0), cy = y + town.y * sy;
    ctx.fillStyle = '#fff7e6'; ctx.strokeStyle = '#17323b'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 6.29); ctx.fill(); ctx.stroke();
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
  playerArrow(ctx, x + state.player.x * sx, y + state.player.y * sy, state.player.facing, 13);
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
    ['#dec084', 'Road (fast)'], ['#3d9db8', 'River / lake'],
    ['#3f7d43', 'Pine forest'], ['#ecc27e', 'Dunes'],
    ['#eef4f8', 'Snowfields'], ['#ef6f53', 'You'],
  ];
  rows.forEach(([color, label], i) => {
    const ry = y + 52 + i * 34;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#8a6238'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.roundRect(lx, ry - 14, 22, 18, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(label, lx + 32, ry);
  });
  ctx.font = `bold 16px ${FONT_BODY}`;
  ctx.fillStyle = '#7a5a30';
  ctx.fillText('M / Esc — close map', lx, y + mh - 8);
  ctx.restore();
}
