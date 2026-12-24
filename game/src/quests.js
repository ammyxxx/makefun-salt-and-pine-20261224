// The survey quest: meet Elder Maren, light the five towers in any
// order you like, then bring the finished map home. Side discoveries
// (landmarks, salt crystals) are tracked beside the main chain.
import { TOWERS, LANDMARKS, ELDER, WORLD } from './world-gen.js';
import { TUNING } from './config.js';
import { dist } from './random.js';

export function createQuestState() {
  return {
    stage: 'meet-elder',          // meet-elder -> light-towers -> return-home -> complete
    litTowers: new Set(),
    discovered: new Set(),
    crystals: 0,
    banner: null,                 // { title, sub, until }
    dialogue: null,               // { speaker, lines, index }
    startedAt: 0,
    finishedAt: null,
  };
}

export function nearestUnlitTower(state) {
  let best = null, bestD = Infinity;
  for (const tower of TOWERS) {
    if (state.quest.litTowers.has(tower.id)) continue;
    const d = dist(state.player.x, state.player.y, tower.x, tower.y);
    if (d < bestD) { bestD = d; best = tower; }
  }
  return best;
}

export function currentObjective(state) {
  const q = state.quest;
  if (q.stage === 'meet-elder') {
    return { label: 'Speak with Elder Maren in Saltmere', x: ELDER.x, y: ELDER.y, kind: 'talk' };
  }
  if (q.stage === 'light-towers') {
    const tower = nearestUnlitTower(state);
    if (tower) {
      return {
        label: `Light ${tower.name} (${q.litTowers.size}/5 lit)`,
        x: tower.x, y: tower.y, kind: 'tower', tower,
      };
    }
  }
  if (q.stage === 'return-home') {
    return { label: 'Bring the finished map to Elder Maren', x: ELDER.x, y: ELDER.y, kind: 'talk' };
  }
  return { label: 'The continent is mapped. Wander free, surveyor.', x: state.player.x, y: state.player.y, kind: 'done' };
}

export function showBanner(state, title, sub, seconds = 3.4) {
  state.quest.banner = { title, sub, until: state.time + seconds };
}

export function talkToElder(state) {
  const q = state.quest;
  if (q.stage === 'meet-elder') {
    q.stage = 'light-towers';
    q.startedAt = state.time;
    q.dialogue = {
      speaker: 'Elder Maren',
      lines: [
        'Surveyor. The five survey towers have gone dark, and our map with them.',
        'Light Brinewatch, Pinewatch, Saltspire, Frostwatch and Dunewatch — any order, any road.',
        'Take Bramble from the stable, or the skiff at Mirror Lake. Roads are faster than fields.',
      ],
      index: 0,
    };
    showBanner(state, 'QUEST UPDATED', 'Light the five survey towers — 0/5');
  } else if (q.stage === 'return-home') {
    q.stage = 'complete';
    q.finishedAt = state.time;
    state.screen = 'ending';
  } else if (q.stage === 'light-towers') {
    q.dialogue = {
      speaker: 'Elder Maren',
      lines: [`${q.litTowers.size} of five beacons burn. The map is remembering itself.`],
      index: 0,
    };
  } else {
    q.dialogue = { speaker: 'Elder Maren', lines: ['The continent knows its own name again. Thank you.'], index: 0 };
  }
}

export function lightTower(state, tower) {
  const q = state.quest;
  if (q.litTowers.has(tower.id)) return false;
  if (q.stage === 'meet-elder') {
    showBanner(state, tower.name.toUpperCase(), 'Dark. Elder Maren in Saltmere holds the survey charter.');
    return false;
  }
  q.litTowers.add(tower.id);
  state.bursts.push({ x: tower.x, y: tower.y - 120, t: 0, color: tower.banner });
  if (q.litTowers.size >= TOWERS.length) {
    q.stage = 'return-home';
    showBanner(state, 'ALL FIVE TOWERS LIT', 'Return the finished map to Elder Maren in Saltmere.', 4.5);
  } else {
    showBanner(state, `${tower.short.toUpperCase()} LIT`, `${q.litTowers.size}/5 survey towers burning.`);
  }
  return true;
}

export function checkDiscoveries(state) {
  const q = state.quest;
  for (const lm of LANDMARKS) {
    if (q.discovered.has(lm.id)) continue;
    if (dist(state.player.x, state.player.y, lm.x, lm.y) < TUNING.discoverRadius) {
      q.discovered.add(lm.id);
      showBanner(state, 'LANDMARK DISCOVERED', `${lm.name} — ${q.discovered.size}/${LANDMARKS.length} found.`);
      state.events.push('discover');
    }
  }
  for (const crystal of state.world.crystals) {
    if (crystal.taken) continue;
    if (dist(state.player.x, state.player.y, crystal.x, crystal.y) < 44) {
      crystal.taken = true;
      q.crystals += 1;
      showBanner(state, 'SALT CRYSTAL', `${q.crystals}/24 collected.`, 2.2);
      state.events.push('crystal');
    }
  }
}

export function surveyPercent(state) {
  const q = state.quest;
  const towerPart = q.litTowers.size / TOWERS.length;
  const landmarkPart = q.discovered.size / LANDMARKS.length;
  return Math.round((towerPart * 0.75 + landmarkPart * 0.25) * 100);
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const WORLD_SIZE_LABEL = `${WORLD.w} x ${WORLD.h}`;
