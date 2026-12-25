// Heads-up display: quest card, compass, stamina, travel mode,
// interaction prompt, dialogue, banners, title and ending screens.
import { PALETTE, FONT_TITLE, FONT_BODY, MODE_LABELS } from './config.js';
import { TOWERS, LANDMARKS, CRYSTAL_TOTAL } from './world-gen.js';
import {
  currentObjective, formatClock, staminaCap, surveyScore, routeOptions,
  dialogueChoices, dialogueChoiceIndex,
} from './quests.js';
import { drawPortrait } from './entities.js';
import { findInteraction } from './player.js';
import { drawMinimap, drawBigMap } from './minimap.js';
import { clamp, dist } from './random.js';
import { STORY_ZH, STORY_EN } from './story.js';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.save();
  ctx.shadowColor = 'rgba(10, 24, 23, 0.5)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 7;
  // vertical gradient glass: lighter at top, deep pine at bottom
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(38,74,68,0.94)');
  grad.addColorStop(0.45, PALETTE.panel);
  grad.addColorStop(1, 'rgba(16,36,34,0.96)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
  ctx.restore();
  // top gloss sheen clipped to the panel
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
  const sheen = ctx.createLinearGradient(x, y, x, y + h * 0.55);
  sheen.addColorStop(0, 'rgba(255,248,225,0.13)');
  sheen.addColorStop(1, 'rgba(255,248,225,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h * 0.55);
  ctx.restore();
  // hairline inner keyline, same amber family on every panel
  ctx.strokeStyle = 'rgba(209, 164, 95, 0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x + 5, y + 5, w - 10, h - 10, Math.max(6, r - 5)); ctx.stroke();
  // corner rivets: tiny amber studs, crafted-object feel
  ctx.fillStyle = 'rgba(209,164,95,0.75)';
  for (const [cx, cy] of [[x + 11, y + 11], [x + w - 11, y + 11], [x + 11, y + h - 11], [x + w - 11, y + h - 11]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 2.1, 0, 6.29); ctx.fill();
  }
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  // Word wrap for English, character wrap for Chinese (no spaces).
  const tokens = /[\u4e00-\u9fff]/.test(text) ? [...text] : text.split(' ');
  const joiner = /[\u4e00-\u9fff]/.test(text) ? '' : ' ';
  let line = '', yy = y;
  for (const word of tokens) {
    const trial = line ? `${line}${joiner}${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

export function drawQuestCard(ctx, state) {
  const q = state.quest;
  const obj = currentObjective(state);
  const meters = Math.round(dist(state.player.x, state.player.y, obj.x, obj.y) / 5);
  panel(ctx, 18, 16, 392, 118);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 25px ${FONT_TITLE}`;
  ctx.fillText('SALT & PINE', 36, 48);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText('OPEN-WORLD SURVEY', 392, 47);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 17px ${FONT_BODY}`;
  wrapText(ctx, `◆ ${obj.label}`, 36, 78, 356, 21);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 15px ${FONT_BODY}`;
  const towerPips = TOWERS.map((t) => (q.litTowers.has(t.id) ? '●' : '○')).join(' ');
  const lit2 = String(q.litTowers.size).padStart(2, '0');
  ctx.fillText(`${towerPips}  TOWERS ${lit2}/05   ${meters} m to objective`, 36, 120);
}

export function drawCompass(ctx, state, viewW) {
  const cx = viewW / 2, w = 340, x = cx - w / 2, y = 16;
  panel(ctx, x, y, w, 40, 12);
  // Compass centres on where the camera looks (screen-up), so turning
  // the view with Z/X or drag swings the compass with it.
  const facingAngle = (state.camera.angle || 0) - Math.PI / 2;
  const points = [['E', 0], ['S', Math.PI / 2], ['W', Math.PI], ['N', -Math.PI / 2]];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 6, y + 4, w - 12, 32, 9); ctx.clip();
  ctx.font = `bold 17px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  for (const [label, angle] of points) {
    let d = angle - facingAngle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const px = cx + (d / (Math.PI / 2)) * (w / 2 - 26);
    ctx.fillStyle = label === 'N' ? PALETTE.coral : PALETTE.cream;
    ctx.fillText(label, px, y + 28);
  }
  const obj = currentObjective(state);
  const objAngle = Math.atan2(obj.y - state.player.y, obj.x - state.player.x);
  let d = objAngle - facingAngle;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const px = cx + clamp(d / (Math.PI / 2), -1, 1) * (w / 2 - 26);
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(px, y + 7); ctx.lineTo(px + 7, y + 17); ctx.lineTo(px, y + 27); ctx.lineTo(px - 7, y + 17);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = PALETTE.cream;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + 42); ctx.lineTo(cx + 7, y + 42); ctx.lineTo(cx, y + 52);
  ctx.closePath(); ctx.fill();
}

export function drawStatusBar(ctx, state, viewH) {
  const p = state.player;
  const q = state.quest;
  panel(ctx, 18, viewH - 96, 340, 78);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 16px ${FONT_BODY}`;
  ctx.fillText(MODE_LABELS[p.mode], 36, viewH - 66);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.fillText(`◆ crystals ${q.crystals}/${CRYSTAL_TOTAL}    ✦ landmarks ${q.discovered.size}/${LANDMARKS.length}`, 36, viewH - 40);
  // stamina
  ctx.fillStyle = 'rgba(255,247,230,0.22)';
  ctx.beginPath(); ctx.roundRect(210, viewH - 80, 128, 13, 6); ctx.fill();
  ctx.fillStyle = p.exhausted ? PALETTE.coral : '#7fd08a';
  ctx.beginPath();
  ctx.roundRect(210, viewH - 80, Math.max(10, 128 * (p.stamina / staminaCap(state))), 13, 6);
  ctx.fill();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 11px ${FONT_BODY}`;
  ctx.fillText('STAMINA', 210, viewH - 86 + 2);
  if (p.onRoad && p.moving) {
    ctx.font = `bold 13px ${FONT_BODY}`;
    const label = 'ROAD BONUS — faster travel';
    panel(ctx, 18, viewH - 132, ctx.measureText(label).width + 32, 28, 9);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(label, 34, viewH - 113);
  }
}

export function drawControlsHint(ctx, viewW, viewH) {
  panel(ctx, viewW - 488, viewH - 62, 470, 44, 12);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 14px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.fillText('WASD · E interact · Z/X or drag — look · T beam · Q routes · M map', viewW - 253, viewH - 34);
}

export function drawInteractPrompt(ctx, state, viewW, viewH) {
  if (state.quest.dialogue) return;
  if (state.player.mode !== 'foot' && state.player.speedNow > 130) return;
  const action = findInteraction(state);
  if (!action) return;
  ctx.font = `bold 18px ${FONT_BODY}`;
  const label = `E — ${action.label}`;
  const w = ctx.measureText(label).width + 44;
  panel(ctx, viewW / 2 - w / 2, viewH - 118, w, 46, 14);
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(viewW / 2 - w / 2 + 12, viewH - 108, 26, 26, 7); ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.fillText('E', viewW / 2 - w / 2 + 25, viewH - 89);
  ctx.fillStyle = PALETTE.cream;
  ctx.textAlign = 'left';
  ctx.fillText(action.label, viewW / 2 - w / 2 + 48, viewH - 89);
}

export function drawBanner(ctx, state, viewW) {
  const banner = state.quest.banner;
  if (!banner || state.time > banner.until) return;
  const remain = banner.until - state.time;
  ctx.save();
  ctx.globalAlpha = clamp(remain / 0.6, 0, 1);
  // Three-layer event banner: world-rule kicker, Georgia event title,
  // consequence line — the banner teaches the rule it announces.
  const kicker = banner.kicker || 'WORLD RULE';
  ctx.font = `bold 34px ${FONT_TITLE}`;
  const titleW = ctx.measureText(banner.title).width;
  ctx.font = `bold 16px ${FONT_BODY}`;
  const subW = ctx.measureText(banner.sub).width;
  const w = Math.max(titleW, subW) + 72;
  panel(ctx, viewW / 2 - w / 2, 104, w, 104, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.fillText(kicker.split('').join('  '), viewW / 2, 130);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 34px ${FONT_TITLE}`;
  ctx.fillText(banner.title, viewW / 2, 166);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 16px ${FONT_BODY}`;
  ctx.fillText(banner.sub, viewW / 2, 192);
  ctx.restore();
}

// Squall forecast: the 95s weather rule as a visible countdown bar
// under the compass, so timing a route is a decision, not a surprise.
export function drawSquallBar(ctx, state, viewW) {
  const cycle = state.time % 95;
  const active = cycle > 77;
  const remain = active ? 95 - cycle : 77 - cycle;
  const w = 340, x = viewW / 2 - w / 2, y = 64;
  panel(ctx, x, y, w, 30, 10);
  ctx.fillStyle = 'rgba(255,247,230,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 10, y + 19, w - 20, 6, 3); ctx.fill();
  const frac = active ? remain / 18 : 1 - remain / 77;
  ctx.fillStyle = active ? '#ef6f53' : remain < 20 ? '#f2b33d' : '#5aa7d6';
  ctx.beginPath(); ctx.roundRect(x + 10, y + 19, Math.max(8, (w - 20) * clamp(frac, 0, 1)), 6, 3); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = active ? '#ffb59d' : PALETTE.cream;
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.fillText(active
    ? `SQUALL — all travel slowed · clears in ${Math.ceil(remain)}s`
    : `squall front in ${Math.ceil(remain)}s · every 95s`, viewW / 2, y + 15);
}

// Route decision panel (Q): distance / time / risk / reward for the
// road vs the shortcut, numbers first — the choice is the gameplay.
export function drawRouteChoice(ctx, state, viewW, viewH) {
  if (!state.quest.showRouteChoice || state.quest.dialogue) return;
  const opts = routeOptions(state);
  const w = 620, h = 196, x = viewW / 2 - w / 2, y = viewH - h - 150;
  panel(ctx, x, y, w, h, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.fillText('CHOOSE YOUR ROUTE — Q to close', x + 28, y + 32);
  opts.forEach((opt, i) => {
    const oy = y + 58 + i * 68;
    ctx.fillStyle = i === 0 ? PALETTE.amber : '#7fe3dc';
    ctx.font = `bold 19px ${FONT_TITLE}`;
    ctx.fillText(`${i + 1}. ${opt.name}`, x + 28, oy);
    ctx.fillStyle = PALETTE.cream;
    ctx.font = `bold 14px ${FONT_BODY}`;
    ctx.fillText(`${opt.dist} · ${opt.time}`, x + 330, oy);
    ctx.fillStyle = '#d8e6e0';
    ctx.font = `13px ${FONT_BODY}`;
    ctx.fillText(`risk: ${opt.risk}   reward: ${opt.reward}`, x + 28, oy + 24);
  });
}

// Region name fading in with its +25 survey points.
export function drawRegionToast(ctx, state, viewW) {
  const toast = state.quest.regionToast;
  if (!toast || state.time > toast.until) return;
  const remain = toast.until - state.time;
  ctx.save();
  ctx.globalAlpha = clamp(Math.min(remain / 0.9, (3.2 - remain) / 0.5), 0, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 40px ${FONT_TITLE}`;
  ctx.shadowColor = 'rgba(10,24,23,0.8)'; ctx.shadowBlur = 14;
  ctx.fillText(toast.name.toUpperCase(), viewW / 2, 216);
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(`✦ region surveyed  +${toast.points}`, viewW / 2, 242);
  ctx.restore();
}

// Visual-novel dialogue (zhi): a wide box along the bottom, the NPC's
// portrait standing at its top-left corner, the surveyor (you) on the
// right, name plate + line in the middle, choices as buttons below.
// Portraits reuse the world person renderer, so hat/hair/prop match
// the character standing in front of you exactly.
function portraitCard(ctx, x, y, w, h, accent) {
  ctx.save();
  ctx.shadowColor = 'rgba(10,24,23,0.55)';
  ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(64,104,96,0.96)');
  grad.addColorStop(1, 'rgba(18,38,36,0.97)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = accent || PALETTE.panelEdge;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.clip();
  // soft radial stage light behind the figure
  const glow = ctx.createRadialGradient(x + w / 2, y + h * 0.42, 8, x + w / 2, y + h * 0.42, w * 0.72);
  glow.addColorStop(0, 'rgba(255,240,200,0.34)');
  glow.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  // ground line the figure stands on
  ctx.fillStyle = 'rgba(209,164,95,0.5)';
  ctx.fillRect(x + 14, y + h - 18, w - 28, 2);
  ctx.restore();
}

export function drawDialogue(ctx, state, viewW, viewH) {
  const dlg = state.quest.dialogue;
  if (!dlg) return;
  // Resolve who is speaking so the portrait is that exact townsfolk.
  const npc = dlg.npc
    || state.world.npcs.find((n) => n.name === dlg.speaker)
    || (dlg.speaker === 'Elder Maren' ? state.world.npcs.find((n) => n.elder) : null);
  // Dim the lower scene so the conversation takes the stage.
  const dim = ctx.createLinearGradient(0, viewH - 330, 0, viewH);
  dim.addColorStop(0, 'rgba(8,22,24,0)');
  dim.addColorStop(1, 'rgba(8,22,24,0.55)');
  ctx.fillStyle = dim;
  ctx.fillRect(0, viewH - 330, viewW, 330);

  const boxX = 48, boxW = viewW - 96, boxH = 196, boxY = viewH - boxH - 24;
  panel(ctx, boxX, boxY, boxW, boxH, 20);

  // NPC portrait at the top-left corner of the box, feet on its rim.
  const cardW = 168, cardH = 158, cardY = boxY - cardH + 34;
  const npcX = boxX + 24;
  portraitCard(ctx, npcX, cardY, cardW, cardH, npc ? npc.color : PALETTE.panelEdge);
  if (npc) {
    drawPortrait(ctx, {
      x: npcX + cardW / 2, y: cardY + cardH - 16, scale: 1.52, facing: 1,
      coat: npc.color, hat: npc.look ? npc.look.hat : 'hair', look: npc.look || {},
    });
  } else {
    // Road sign: the board itself is the portrait.
    ctx.fillStyle = '#6d4a2a';
    ctx.fillRect(npcX + cardW / 2 - 5, cardY + 74, 10, 66);
    ctx.fillStyle = '#a8763e';
    ctx.beginPath(); ctx.roundRect(npcX + 24, cardY + 34, cardW - 48, 52, 8); ctx.fill();
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(npcX + 24, cardY + 34, cardW - 48, 52, 8); ctx.stroke();
    ctx.fillStyle = '#fff7e6';
    ctx.font = `bold 30px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('?  →', npcX + cardW / 2, cardY + 70);
  }

  // The surveyor — you — on the right, facing the speaker.
  const heroX = boxX + boxW - 24 - cardW;
  portraitCard(ctx, heroX, cardY, cardW, cardH, '#1f7a72');
  drawPortrait(ctx, {
    x: heroX + cardW / 2, y: cardY + cardH - 16, scale: 1.52, facing: -1,
    coat: '#1f7a72', skin: '#f2c49b', hat: 'surveyor', look: {},
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 11px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.fillText('YOU · THE SURVEYOR', heroX + cardW / 2, boxY + boxH - 14);

  // Name plate, line, progress.
  const textX = boxX + 228, textW = heroX - textX - 36;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = `bold 21px ${FONT_TITLE}`;
  const nameW = ctx.measureText(dlg.speaker).width + 36;
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(textX, boxY + 22, nameW, 38, 10); ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(dlg.speaker, textX + 18, boxY + 49);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT_BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${dlg.index + 1} / ${dlg.lines.length}`, textX + textW, boxY + 46);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `21px ${FONT_BODY}`;
  wrapText(ctx, dlg.lines[dlg.index], textX + 4, boxY + 96, textW - 8, 30);

  // Choices: numbered buttons, highlighted one confirms with E/click.
  const choices = dialogueChoices(dlg);
  const selected = dialogueChoiceIndex(dlg);
  ctx.font = `bold 16px ${FONT_BODY}`;
  let cx = textX;
  const cy = boxY + boxH - 58;
  dlg.choiceRects = choices.map((choice, i) => {
    const label = `${i + 1}.  ${choice.label}`;
    const w = ctx.measureText(label).width + 40;
    const rect = { x: cx, y: cy, w, h: 42 };
    if (i === selected) {
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath(); ctx.roundRect(cx, cy, w, 42, 12); ctx.fill();
      ctx.fillStyle = PALETTE.ink;
    } else {
      ctx.fillStyle = 'rgba(241,235,221,0.10)';
      ctx.beginPath(); ctx.roundRect(cx, cy, w, 42, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(209,164,95,0.65)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(cx, cy, w, 42, 12); ctx.stroke();
      ctx.fillStyle = PALETTE.cream;
    }
    ctx.fillText(label, cx + 20, cy + 28);
    cx += w + 14;
    return rect;
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText('↑↓ choose · E / click confirm', textX + textW, cy + 28);
  ctx.textAlign = 'left';
}

export function drawTitleScreen(ctx, state, viewW, viewH) {
  ctx.fillStyle = 'rgba(10,30,38,0.42)';
  ctx.fillRect(0, 0, viewW, viewH);
  panel(ctx, 56, 36, 640, 648, 22);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.fillText('盐屿 · THE SALT ISLE — SQUALL EVERY 95s · 5 TOWERS', 96, 86);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 56px ${FONT_TITLE}`;
  ctx.fillText('SALT & PINE', 94, 148);
  // Chinese original, unaltered, then the English counterpart.
  ctx.font = `16px ${FONT_BODY}`;
  ctx.fillStyle = '#f1ebdd';
  let y = 186;
  for (const line of STORY_ZH) y = wrapText(ctx, line, 96, y, 562, 23) + 29;
  ctx.font = `italic 13.5px ${FONT_BODY}`;
  ctx.fillStyle = '#b9cdc4';
  y += 2;
  for (const line of STORY_EN.slice(0, 2)) y = wrapText(ctx, line, 96, y, 562, 19) + 23;
  ctx.font = `bold 14px ${FONT_BODY}`;
  ctx.fillStyle = PALETTE.cream;
  const lines = [
    'WASD / arrows — move        Shift — sprint',
    'E — talk, light towers, ride, sail',
    'Z/X or drag — turn the view        C — face north',
    'M — parchment map        T — beam travel between lit towers',
    'Stay on the roads — the scenery is for looking at',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 96, y + 18 + i * 23));
  const pulse = 0.72 + Math.sin(state.time * 3.2) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 23px ${FONT_TITLE}`;
  ctx.fillText('Press ENTER or click to begin the survey', 96, 664);
  ctx.restore();
}

export function drawEndingScreen(ctx, state, viewW, viewH) {
  ctx.fillStyle = 'rgba(10,30,38,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  panel(ctx, viewW / 2 - 360, 96, 720, 500, 22);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 18px ${FONT_BODY}`;
  ctx.fillText('THE SURVEY IS COMPLETE', viewW / 2, 158);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 58px ${FONT_TITLE}`;
  ctx.fillText('The Continent Is Mapped', viewW / 2, 222);
  ctx.font = `19px ${FONT_BODY}`;
  ctx.fillStyle = '#d8e6e0';
  wrapText(ctx,
    'Five beacons burn from the salt coast to the snowfields. ' +
    'Every road, river and rooftop has its name back.',
    viewW / 2 - 290, 268, 580, 28);
  const q = state.quest;
  const elapsed = q.finishedAt !== null ? q.finishedAt - q.startedAt : state.time;
  const rows = [
    ['Survey towers lit', `${q.litTowers.size} / 5`],
    ['Landmarks discovered', `${q.discovered.size} / ${LANDMARKS.length}`],
    ['Salt crystals', `${q.crystals} / ${CRYSTAL_TOTAL}`],
    ['Survey time', formatClock(elapsed)],
    ['Survey score', `${surveyScore(state).points} pts`],
    ['Grade', surveyScore(state).grade],
  ];
  ctx.font = `bold 21px ${FONT_BODY}`;
  rows.forEach(([label, value], i) => {
    const y = 344 + i * 34;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(label, viewW / 2 - 260, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(value, viewW / 2 + 260, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 19px ${FONT_BODY}`;
  ctx.fillText('ENTER — keep wandering      R — survey again', viewW / 2, 552);
}

export function drawHud(ctx, state, viewW, viewH) {
  if (state.mapOpen && state.screen === 'play') {
    drawBigMap(ctx, state, viewW, viewH);
    return;
  }
  if (state.screen === 'title') {
    drawTitleScreen(ctx, state, viewW, viewH);
    return;
  }
  drawQuestCard(ctx, state);
  drawCompass(ctx, state, viewW);
  drawSquallBar(ctx, state, viewW);
  drawRegionToast(ctx, state, viewW);
  drawMinimap(ctx, state, viewW - 286, 16, 268, 176);
  if (!state.quest.dialogue) {
    drawStatusBar(ctx, state, viewH);
    drawControlsHint(ctx, viewW, viewH);
  }
  drawBanner(ctx, state, viewW);
  drawRouteChoice(ctx, state, viewW, viewH);
  drawInteractPrompt(ctx, state, viewW, viewH);
  drawDialogue(ctx, state, viewW, viewH);
  if (state.screen === 'ending') drawEndingScreen(ctx, state, viewW, viewH);
}
