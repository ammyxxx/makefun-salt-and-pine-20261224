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
import { menuItems, settingsItems, tourTower, CHARACTERS, selectedCharacter } from './title.js';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.save();
  ctx.shadowColor = 'rgba(10, 24, 23, 0.5)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 7;
  // Deep-teal lacquer: near-black teal at the base rising to a
  // lit teal shoulder, so panels sit into dusk/night scenes
  // instead of floating as bright green slabs (Gemini review).
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(14,74,68,0.95)'); // lit teal shoulder
  grad.addColorStop(0.45, PALETTE.panel);       // deep teal
  grad.addColorStop(1, 'rgba(4,34,31,0.98)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
  ctx.restore();
  // top gloss sheen clipped to the panel
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip();
  const sheen = ctx.createLinearGradient(x, y, x, y + h * 0.55);
  sheen.addColorStop(0, 'rgba(244,238,220,0.13)'); // salt-paper sheen
  sheen.addColorStop(1, 'rgba(255,248,225,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h * 0.55);
  ctx.restore();
  // Double gold edge: inner hairline inlay inside the outer rule,
  // with short corner ticks where the two rules would meet —
  // lacquered plaque, not a rounded rectangle with a border.
  ctx.strokeStyle = PALETTE.panelKeyline;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x + 5, y + 5, w - 10, h - 10, Math.max(6, r - 5)); ctx.stroke();
  ctx.strokeStyle = 'rgba(217,180,92,0.9)';
  ctx.lineWidth = 1.6;
  const tick = 9;
  ctx.beginPath();
  for (const [cx, cy, sx, sy] of [
    [x + 5, y + 5, 1, 1], [x + w - 5, y + 5, -1, 1],
    [x + 5, y + h - 5, 1, -1], [x + w - 5, y + h - 5, -1, -1],
  ]) {
    ctx.moveTo(cx + sx * tick, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * tick);
  }
  ctx.stroke();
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
  // Critique pass: HUD converged — every plaque shrinks ~15% and
  // hugs its corner so the world, not the chrome, fills the frame.
  panel(ctx, 14, 12, 354, 100);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 22px ${FONT_TITLE}`;
  ctx.fillText('SALT & PINE', 30, 42);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 11px ${FONT_BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText('LIGHT 6 TOWERS · RIDE · SAIL', 352, 41);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 16px ${FONT_BODY}`;
  wrapText(ctx, `◆ ${obj.label}`, 30, 68, 304, 20);
  // Six tower slots (zhi: 仙岛是第六塔): five town towers plus the
  // Fairy Isle pagoda. The sixth slot stays a dashed silhouette
  // with a '?' until the five burn — nobody remembers it before
  // then — then it gains a gold edge, and fills gold when lit.
  const sixthRevealed = q.litTowers.size >= TOWERS.length
    || ['sail-fairy-isle', 'fairy-isle-finale', 'complete'].includes(q.stage);
  const slots = TOWERS.map((t) => ({ lit: q.litTowers.has(t.id), hidden: false }));
  slots.push({ lit: !!q.sixthLit, hidden: !sixthRevealed });
  slots.forEach((slot, i) => {
    const sx = 34 + i * 21, sy = 99; // slot baseline
    ctx.save();
    if (slot.hidden) ctx.setLineDash([3, 3]);
    ctx.strokeStyle = slot.hidden ? 'rgba(244,238,220,0.45)' : PALETTE.amber;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx - 6, sy); ctx.lineTo(sx - 3.4, sy - 13);
    ctx.lineTo(sx + 3.4, sy - 13); ctx.lineTo(sx + 6, sy);
    ctx.closePath();
    if (slot.lit) { ctx.fillStyle = PALETTE.amber; ctx.fill(); }
    ctx.stroke();
    ctx.setLineDash([]);
    if (slot.hidden) {
      ctx.fillStyle = 'rgba(244,238,220,0.65)';
      ctx.font = `bold 10px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.fillText('?', sx, sy - 3);
      ctx.textAlign = 'left';
    } else if (slot.lit) {
      ctx.fillStyle = '#FFF3C4';
      ctx.beginPath(); ctx.arc(sx, sy - 16, 2.6, 0, 6.29); ctx.fill();
    }
    ctx.restore();
  });
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 14px ${FONT_BODY}`;
  const litCount = q.litTowers.size + (q.sixthLit ? 1 : 0);
  const lit2 = String(litCount).padStart(2, '0');
  ctx.fillText(`${lit2}/06 · ${meters} m`, 168, 98);
}

export function drawCompass(ctx, state, viewW) {
  const cx = viewW / 2, w = 284, x = cx - w / 2, y = 12;
  panel(ctx, x, y, w, 36, 12);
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
  panel(ctx, 14, viewH - 82, 302, 68);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 15px ${FONT_BODY}`;
  ctx.fillText(MODE_LABELS[p.mode], 30, viewH - 54);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 14px ${FONT_BODY}`;
  ctx.fillText(`◆ crystals ${q.crystals}/${CRYSTAL_TOTAL}   ✦ landmarks ${q.discovered.size}/${LANDMARKS.length}`, 30, viewH - 30);
  // stamina
  ctx.fillStyle = 'rgba(255,247,230,0.22)';
  ctx.beginPath(); ctx.roundRect(196, viewH - 68, 104, 12, 6); ctx.fill();
  ctx.fillStyle = p.exhausted ? PALETTE.amber : PALETTE.tide;
  ctx.beginPath();
  ctx.roundRect(196, viewH - 68, Math.max(10, 104 * (p.stamina / staminaCap(state))), 12, 6);
  ctx.fill();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 10px ${FONT_BODY}`;
  ctx.fillText('STAMINA', 196, viewH - 72);
  if (p.onRoad && p.moving) {
    ctx.font = `bold 12px ${FONT_BODY}`;
    const label = 'ROAD BONUS — faster travel';
    panel(ctx, 14, viewH - 114, ctx.measureText(label).width + 28, 26, 9);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(label, 28, viewH - 96);
  }
}

export function drawControlsHint(ctx, viewW, viewH) {
  panel(ctx, viewW - 414, viewH - 52, 400, 38, 12);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 13px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.fillText('WASD · E interact · Z/X look · T beam · Q routes · M map', viewW - 214, viewH - 28);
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
  const w = 284, x = viewW / 2 - w / 2, y = 54;
  panel(ctx, x, y, w, 28, 10);
  ctx.fillStyle = 'rgba(255,247,230,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 10, y + 19, w - 20, 6, 3); ctx.fill();
  const frac = active ? remain / 18 : 1 - remain / 77;
  ctx.fillStyle = active ? '#ef6f53' : remain < 20 ? '#f2b33d' : '#5aa7d6';
  ctx.beginPath(); ctx.roundRect(x + 10, y + 19, Math.max(8, (w - 20) * clamp(frac, 0, 1)), 6, 3); ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = active ? '#ffb59d' : PALETTE.cream;
  ctx.font = `bold 12px ${FONT_BODY}`;
  const sea = state.weather.storm === 'sea' || state.player.mode === 'boat';
  ctx.fillText(active
    ? (sea ? `OCEAN STORM 海洋风暴 · ${Math.ceil(remain)}s`
           : `LAND RAINSTORM 陆地暴风雨 · ${Math.ceil(remain)}s`)
    : `storm in ${Math.ceil(remain)}s · land rain / sea storm`, viewW / 2, y + 15);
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
    ctx.fillStyle = i === 0 ? PALETTE.amber : PALETTE.tide;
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
  grad.addColorStop(0, 'rgba(23,80,74,0.96)');  // pine green
  grad.addColorStop(1, 'rgba(12,43,40,0.97)');  // deep-sea green
  ctx.fillStyle = grad;
  ctx.strokeStyle = accent || PALETTE.panelEdge;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.clip();
  // soft radial stage light behind the figure
  const glow = ctx.createRadialGradient(x + w / 2, y + h * 0.42, 8, x + w / 2, y + h * 0.42, w * 0.72);
  glow.addColorStop(0, 'rgba(216,169,78,0.36)'); // salt-crystal gold stage light
  glow.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  // ground line the figure stands on
  ctx.fillStyle = 'rgba(216,169,78,0.55)';
  ctx.fillRect(x + 14, y + h - 18, w - 28, 2);
  ctx.restore();
}

export function drawDialogue(ctx, state, viewW, viewH) {
  const dlg = state.quest.dialogue;
  if (!dlg) return;
  // Resolve who is speaking so the portrait is that exact townsfolk.
  // Opening scene: a different townsfolk tells each line.
  const speaker = (dlg.speakers && dlg.speakers[dlg.index]) || dlg.speaker;
  const npc = (dlg.npcs && dlg.npcs[dlg.index]) || dlg.npc
    || state.world.npcs.find((n) => n.name === speaker)
    || (speaker === 'Elder Maren' ? state.world.npcs.find((n) => n.elder) : null);
  // Three-block visual-novel stage (GPT image review): NPC portrait
  // top-left, surveyor bottom-right, dialogue box centre-bottom,
  // three choices. Every other HUD element is hidden (drawHud).
  const dim = ctx.createLinearGradient(0, 0, 0, viewH);
  dim.addColorStop(0, 'rgba(8,22,24,0.18)');
  dim.addColorStop(0.55, 'rgba(8,22,24,0.08)');
  dim.addColorStop(1, 'rgba(8,22,24,0.58)');
  ctx.fillStyle = dim;
  ctx.fillRect(0, 0, viewW, viewH);

  const cardW = 204, cardH = 244;
  // Block 1 — NPC, top-left.
  const npcX = 36, npcY = 32;
  portraitCard(ctx, npcX, npcY, cardW, cardH, npc ? npc.color : PALETTE.panelEdge);
  if (npc) {
    ctx.save(); ctx.beginPath(); ctx.roundRect(npcX + 3, npcY + 3, cardW - 6, cardH - 6, 15); ctx.clip();
    drawPortrait(ctx, {
      x: npcX + cardW / 2, y: npcY + cardH - 20, scale: 2.15, facing: 1,
      coat: npc.color, hat: npc.look ? npc.look.hat : 'hair', look: npc.look || {},
    });
    ctx.restore();
  } else {
    ctx.fillStyle = '#6d4a2a';
    ctx.fillRect(npcX + cardW / 2 - 6, npcY + 96, 12, 104);
    ctx.fillStyle = '#a8763e';
    ctx.beginPath(); ctx.roundRect(npcX + 28, npcY + 44, cardW - 56, 64, 8); ctx.fill();
    ctx.strokeStyle = '#6d4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(npcX + 28, npcY + 44, cardW - 56, 64, 8); ctx.stroke();
    ctx.fillStyle = '#fff7e6';
    ctx.font = `bold 36px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('?  →', npcX + cardW / 2, npcY + 88);
  }
  ctx.font = `bold 15px ${FONT_BODY}`;
  const npcNameW = Math.min(cardW - 24, ctx.measureText(speaker).width + 30);
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(npcX + cardW / 2 - npcNameW / 2, npcY + 12, npcNameW, 30, 9); ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.fillText(speaker, npcX + cardW / 2, npcY + 33);
  if (npc && npc.look && npc.look.job) {
    ctx.font = `bold 11px ${FONT_BODY}`; ctx.fillStyle = PALETTE.cream;
    ctx.fillText(npc.look.job.toUpperCase(), npcX + cardW / 2, npcY + cardH - 24);
  }

  // Block 2 — the surveyor, bottom-right, facing the speaker.
  const heroX = viewW - 36 - cardW, heroY = viewH - 180 - cardH;
  portraitCard(ctx, heroX, heroY, cardW, cardH, PALETTE.tide);
  const hero = selectedCharacter(state);
  ctx.save(); ctx.beginPath(); ctx.roundRect(heroX + 3, heroY + 3, cardW - 6, cardH - 6, 15); ctx.clip();
  drawPortrait(ctx, {
    x: heroX + cardW / 2, y: heroY + cardH - 20, scale: 2.15, facing: -1,
    coat: hero.coat, skin: hero.skin, hat: hero.hat,
    look: { hair: hero.hair, hairStyle: hero.hairStyle, trim: hero.trim, prop: hero.prop },
  });
  ctx.restore();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(heroX + cardW / 2 - 62, heroY + 12, 124, 30, 9); ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `bold 13px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.fillText('YOU · SURVEYOR', heroX + cardW / 2, heroY + 32);

  // Block 3 — dialogue box, centre-bottom, clear of both portraits.
  const boxW = 764, boxH = 188;
  const boxX = (viewW - boxW) / 2, boxY = viewH - boxH - 22;
  panel(ctx, boxX, boxY, boxW, boxH, 20);
  const textX = boxX + 34, textW = boxW - 68;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = `bold 21px ${FONT_TITLE}`;
  const nameW = ctx.measureText(speaker).width + 36;
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.roundRect(textX, boxY + 20, nameW, 38, 10); ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.fillText(speaker, textX + 18, boxY + 47);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT_BODY}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${dlg.index + 1} / ${dlg.lines.length}`, textX + textW, boxY + 44);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `21px ${FONT_BODY}`;
  wrapText(ctx, dlg.lines[dlg.index], textX + 2, boxY + 92, textW - 4, 30);

  // Three choices in a row; highlighted one confirms with E/click.
  const choices = dialogueChoices(dlg);
  const selected = dialogueChoiceIndex(dlg);
  ctx.font = `bold 16px ${FONT_BODY}`;
  const gap = 14;
  const widths = choices.map((c, i) => ctx.measureText(`${i + 1}.  ${c.label}`).width + 38);
  let cx = textX + Math.max(0, (textW - widths.reduce((a, b) => a + b, 0) - gap * (choices.length - 1)) / 2);
  const cy = boxY + boxH - 60;
  dlg.choiceRects = choices.map((choice, i) => {
    const label = `${i + 1}.  ${choice.label}`;
    const w = widths[i];
    const rect = { x: cx, y: cy, w, h: 42 };
    if (i === selected) {
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath(); ctx.roundRect(cx, cy, w, 42, 12); ctx.fill();
      ctx.fillStyle = PALETTE.ink;
    } else {
      ctx.fillStyle = 'rgba(244,238,220,0.10)';
      ctx.beginPath(); ctx.roundRect(cx, cy, w, 42, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(216,169,78,0.65)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(cx, cy, w, 42, 12); ctx.stroke();
      ctx.fillStyle = PALETTE.cream;
    }
    ctx.textAlign = 'center';
    ctx.fillText(label, cx + w / 2, cy + 28);
    cx += w + gap;
    return rect;
  });
  ctx.textAlign = 'left';
}


// Conventional start screen (zhi): title and big menu centred —
// 盐屿 / SALT & PINE up top, one-line English tagline, then just
// Start Game / Character / Settings. Behind it the opening
// cinematic orbits the five towers, captioned top-right. No NPC
// carousel (zhi) — townsfolk introduce the story in the opening
// dialogue after Start Game. No gameplay HUD on this screen.
export function drawTitleScreen(ctx, state, viewW, viewH) {
  const cx = viewW / 2;
  // Centre shade band so the centred title/menu read over the live
  // backdrop while the orbiting tower stays bright on the right.
  const shade = ctx.createLinearGradient(0, 0, viewW, 0);
  shade.addColorStop(0, 'rgba(8,26,24,0.10)');
  shade.addColorStop(0.30, 'rgba(8,26,24,0.42)');
  shade.addColorStop(0.50, 'rgba(8,26,24,0.58)');
  shade.addColorStop(0.70, 'rgba(8,26,24,0.34)');
  shade.addColorStop(1, 'rgba(8,26,24,0.05)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, viewW, viewH);
  const foot = ctx.createLinearGradient(0, viewH - 190, 0, viewH);
  foot.addColorStop(0, 'rgba(8,26,24,0)');
  foot.addColorStop(1, 'rgba(8,26,24,0.45)');
  ctx.fillStyle = foot;
  ctx.fillRect(0, viewH - 190, viewW, 190);
  const head = ctx.createLinearGradient(0, 0, 0, 230);
  head.addColorStop(0, 'rgba(8,26,24,0.45)');
  head.addColorStop(1, 'rgba(8,26,24,0)');
  ctx.fillStyle = head;
  ctx.fillRect(0, 0, viewW, 230);

  // ---- Centred title block ----
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(7,24,22,0.65)';
  ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 88px ${FONT_TITLE}`;
  ctx.fillText('盐屿', cx, 116);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = `bold 40px ${FONT_TITLE}`;
  ctx.fillText('S A L T   &   P I N E', cx, 168);
  ctx.shadowBlur = 8;
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `italic 19px ${FONT_TITLE}`;
  ctx.fillText('Where the tide recedes, light the six towers and map the continent.', cx, 202);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(216,169,78,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx - 190, 222); ctx.lineTo(cx + 190, 222); ctx.stroke();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.arc(cx, 222, 4, 0, 6.29); ctx.fill();

  // ---- Centred big menu: Start Game / Character / Settings ----
  const items = menuItems(state);
  const bw = 420, bh = 68, gap = 16, menuY = 258;
  state.title.menuRects = items.map((item, i) => {
    const bx = cx - bw / 2, by = menuY + i * (bh + gap);
    const selected = i === state.title.menuIndex && item.enabled;
    ctx.save();
    ctx.shadowColor = 'rgba(7,24,22,0.55)';
    ctx.shadowBlur = selected ? 18 : 10;
    ctx.shadowOffsetY = 4;
    if (selected) {
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
    } else {
      ctx.fillStyle = item.enabled ? 'rgba(12,43,40,0.82)' : 'rgba(12,43,40,0.55)';
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill();
      ctx.strokeStyle = item.enabled ? 'rgba(216,169,78,0.65)' : 'rgba(203,191,163,0.30)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.stroke();
    }
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = selected ? PALETTE.ink : item.enabled ? PALETTE.cream : 'rgba(203,191,163,0.55)';
    ctx.font = `bold 27px ${FONT_TITLE}`;
    ctx.fillText(item.label, cx, by + 44);
    if (selected) {
      ctx.font = `bold 20px ${FONT_TITLE}`;
      ctx.fillText('◆', bx + 34, by + 43);
      ctx.fillText('◆', bx + bw - 34, by + 43);
    }
    return { x: bx, y: by, w: bw, h: bh };
  });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT_BODY}`;
  ctx.textAlign = 'center';
  ctx.fillText('↑↓ select · Enter confirm · Esc pauses back to this menu', cx, menuY + items.length * (bh + gap) + 12);
  ctx.textAlign = 'left';

  // ---- Top-right: opening-tour caption for the tower in frame ----
  const { tower, index } = tourTower(state);
  panel(ctx, viewW - 372, 40, 324, 92, 16);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 12px ${FONT_BODY}`;
  ctx.fillText('OPENING TOUR — FIVE TOWERS, ONE UNREMEMBERED', viewW - 344, 70);
  ctx.fillStyle = PALETTE.cream;
  ctx.font = `bold 24px ${FONT_TITLE}`;
  ctx.fillText(tower.name, viewW - 344, 102);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i === index ? PALETTE.amber : 'rgba(244,238,220,0.35)';
    ctx.beginPath(); ctx.arc(viewW - 96 + i * 20, 94, i === index ? 6 : 4, 0, 6.29); ctx.fill();
  }

  // ---- Character page: six protagonist designs, 3x2 grid ----
  if (state.title.characterOpen) {
    ctx.fillStyle = 'rgba(8,26,24,0.78)';
    ctx.fillRect(0, 0, viewW, viewH);
    const pw = 960, ph = 600, px = cx - pw / 2, py = (viewH - ph) / 2;
    panel(ctx, px, py, pw, ph, 22);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.cream;
    ctx.font = `bold 42px ${FONT_TITLE}`;
    ctx.fillText('Character', cx, py + 62);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT_BODY}`;
    ctx.fillText('Choose your surveyor — arrows to browse, Enter to confirm, Esc to go back', cx, py + 92);
    const cardW = 288, cardH = 212, gapX = 18, gapY = 18;
    const gridX = cx - (cardW * 3 + gapX * 2) / 2, gridY = py + 116;
    state.title.characterRects = CHARACTERS.map((ch, i) => {
      const bx = gridX + (i % 3) * (cardW + gapX);
      const by = gridY + Math.floor(i / 3) * (cardH + gapY);
      const cursor = i === state.title.characterCursor;
      const chosen = i === state.title.characterIndex;
      ctx.fillStyle = cursor ? 'rgba(216,169,78,0.20)' : 'rgba(244,238,220,0.06)';
      ctx.beginPath(); ctx.roundRect(bx, by, cardW, cardH, 16); ctx.fill();
      ctx.strokeStyle = cursor ? PALETTE.amber : chosen ? 'rgba(111,183,165,0.85)' : 'rgba(203,191,163,0.35)';
      ctx.lineWidth = cursor ? 3.4 : 1.8;
      ctx.beginPath(); ctx.roundRect(bx, by, cardW, cardH, 16); ctx.stroke();
      portraitCard(ctx, bx + 18, by + 16, 104, cardH - 32, ch.coat);
      drawPortrait(ctx, {
        x: bx + 70, y: by + cardH - 24, scale: 1.62, facing: 1,
        coat: ch.coat, skin: ch.skin, hat: ch.hat,
        look: { hair: ch.hair, hairStyle: ch.hairStyle, trim: ch.trim, prop: ch.prop },
      });
      const tx = bx + 138;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `bold 12px ${FONT_BODY}`;
      ctx.fillText(`${i + 1} · ${ch.zh}`, tx, by + 44);
      ctx.fillStyle = PALETTE.cream;
      ctx.font = `bold 20px ${FONT_TITLE}`;
      wrapText(ctx, ch.name, tx, by + 72, cardW - 156, 24);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `13px ${FONT_BODY}`;
      wrapText(ctx, ch.desc, tx, by + 126, cardW - 156, 18);
      if (chosen) {
        ctx.fillStyle = PALETTE.tide;
        ctx.font = `bold 13px ${FONT_BODY}`;
        ctx.fillText('✓ SELECTED', tx, by + cardH - 22);
      }
      ctx.textAlign = 'center';
      return { x: bx, y: by, w: cardW, h: cardH };
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT_BODY}`;
    ctx.fillText('Click a card to choose · Enter confirm · Esc back', cx, py + ph - 26);
    ctx.textAlign = 'left';
  }

  // ---- Settings overlay ----
  if (state.title.settingsOpen) {
    ctx.fillStyle = 'rgba(8,26,24,0.55)';
    ctx.fillRect(0, 0, viewW, viewH);
    const sw = 460, sh = 330, sx = (viewW - sw) / 2, sy = (viewH - sh) / 2;
    panel(ctx, sx, sy, sw, sh, 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.cream;
    ctx.font = `bold 34px ${FONT_TITLE}`;
    ctx.fillText('Settings', viewW / 2, sy + 58);
    ctx.textAlign = 'left';
    const sItems = settingsItems(state);
    state.title.settingsRects = sItems.map((item, i) => {
      const bx = sx + 36, by = sy + 92 + i * 64, bw = sw - 72, bh = 52;
      const selected = i === state.title.settingsIndex;
      if (selected) {
        ctx.fillStyle = PALETTE.amber;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(244,238,220,0.09)';
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill();
        ctx.strokeStyle = 'rgba(216,169,78,0.55)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.stroke();
      }
      ctx.fillStyle = selected ? PALETTE.ink : PALETTE.cream;
      ctx.font = `bold 19px ${FONT_BODY}`;
      ctx.fillText(item.label, bx + 22, by + 34);
      if (item.value) {
        ctx.textAlign = 'right';
        ctx.fillText(item.value, bx + bw - 22, by + 34);
        ctx.textAlign = 'left';
      }
      return { x: bx, y: by, w: bw, h: bh };
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.fillText('↑↓ select · Enter change · Esc back', viewW / 2, sy + sh - 24);
    ctx.textAlign = 'left';
  }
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
    'Six beacons burn from the snowfields to Fairy Isle. ' +
    'Every road, river and rooftop has its name back.',
    viewW / 2 - 290, 268, 580, 28);
  const q = state.quest;
  const elapsed = q.finishedAt !== null ? q.finishedAt - q.startedAt : state.time;
  const rows = [
    ['Towers lit (incl. the sixth)', `${q.litTowers.size + (q.sixthLit ? 1 : 0)} / 6`],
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
  if (state.quest.dialogue) {
    // Dialogue stage: three blocks only, every HUD element hidden.
    drawDialogue(ctx, state, viewW, viewH);
    return;
  }
  drawQuestCard(ctx, state);
  drawCompass(ctx, state, viewW);
  drawSquallBar(ctx, state, viewW);
  drawRegionToast(ctx, state, viewW);
  drawMinimap(ctx, state, viewW - 244, 12, 230, 151);
  drawStatusBar(ctx, state, viewH);
  if (state.player.mode === 'boat' && (state.sailRisk || 0) > 0.03) {
    const w = 340, x = viewW / 2 - w / 2, y = viewH - 176;
    panel(ctx, x, y, w, 44, 12);
    ctx.fillStyle = '#FFB59D'; ctx.textAlign = 'center';
    ctx.font = `bold 14px ${FONT_BODY}`;
    ctx.fillText('⚠ CAPSIZE RISK 翻船危险 — hold the buoyed lane', viewW / 2, y + 19);
    ctx.fillStyle = 'rgba(255,247,230,0.22)';
    ctx.beginPath(); ctx.roundRect(x + 18, y + 27, w - 36, 9, 5); ctx.fill();
    ctx.fillStyle = '#C9452C';
    ctx.beginPath(); ctx.roundRect(x + 18, y + 27, Math.max(9, (w - 36) * state.sailRisk), 9, 5); ctx.fill();
  }
  drawControlsHint(ctx, viewW, viewH);
  drawBanner(ctx, state, viewW);
  drawRouteChoice(ctx, state, viewW, viewH);
  drawInteractPrompt(ctx, state, viewW, viewH);
  if (state.screen === 'ending') drawEndingScreen(ctx, state, viewW, viewH);
}
