// The survey quest: meet Elder Maren, light the five towers in any
// order you like, then bring the finished map home. Side discoveries
// (landmarks, salt crystals) are tracked beside the main chain.
import { TOWERS, TOWER_REGIONS, LANDMARKS, ELDER, WORLD, TOWNS, CRYSTAL_TOTAL, biomeAt, islandFactor, ISLAND_PIER } from './world-gen.js';
import { TUNING } from './config.js';
import { dist } from './random.js';
import { BANNER_LINES, STORY_EN } from './story.js';
import { dialogueForNpc } from './npc-dialogue.js';

export function createQuestState() {
  return {
    stage: 'meet-elder',          // meet-elder -> light-towers -> sail-fairy-isle -> fairy-isle-finale -> complete
    litTowers: new Set(),
    sixthLit: false, // Fairy Isle pagoda = the sixth tower (zhi: 仙岛是第六塔)
    discovered: new Set(),
    crystals: 0,
    banner: null,                 // { title, sub, until }
    dialogue: null,               // { speaker, lines, index }
    visitedRegions: new Set(),    // region ids, +25 survey points each
    regionToast: null,            // { name, until } fading region name
    showRouteChoice: false,       // route decision panel (Q / signposts)
    startedAt: 0,
    finishedAt: null,
  };
}

// Route order (zhi: 路线雪原草甸沙丘松林盐海岸仙岛): Frostwatch
// (snowfields) -> Saltspire (meadow) -> Dunewatch (dunes) ->
// Pinewatch (pine forest) -> Brinewatch (salt coast, last) -> sail
// to Fairy Isle. The fifth light drops you at Brinehaven harbour.
export const TOWER_ORDER = ['frostwatch', 'saltspire', 'dunewatch', 'pinewatch', 'brinewatch'];
export const ROUTE_LABEL = '雪原 → 草甸 → 沙丘 → 松林 → 盐海岸 → 仙岛';
export function nearestUnlitTower(state) {
  for (const id of TOWER_ORDER) {
    if (!state.quest.litTowers.has(id)) return TOWERS.find((t) => t.id === id);
  }
  return null;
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
        label: `Light ${tower.short} Tower (${q.litTowers.size}/6)`,
        x: tower.x, y: tower.y, kind: 'tower', tower,
      };
    }
  }
  if (q.stage === 'sail-fairy-isle') {
    return { label: 'Finale: sail the buoyed lane to Fairy Isle 仙岛 — the sixth tower waits', x: ISLAND_PIER.x, y: ISLAND_PIER.y, kind: 'sail' };
  }
  if (q.stage === 'fairy-isle-finale') {
    const pagoda = LANDMARKS.find((lm) => lm.id === 'gullrock');
    return { label: 'Finale: light the sixth tower — climb the Fairy Isle pagoda 仙岛宝塔', x: pagoda.x, y: pagoda.y, kind: 'finale' };
  }
  return { label: 'Six towers burn — wander free', x: state.player.x, y: state.player.y, kind: 'done' };
}

// Visual-novel dialogue choices (zhi): every conversation ends with a
// choice, not just a dismiss. Asking about the road opens the Q route
// panel, so talking to townsfolk feeds the route decision.
export function dialogueChoices(dlg) {
  if (!dlg) return [];
  if (dlg.choices) return dlg.choices;
  const last = dlg.index >= dlg.lines.length - 1;
  // Opening story (zhi): townsfolk tell it line by line, skippable.
  if (dlg.kind === 'opening') {
    return last
      ? [{ label: 'Begin the survey ▸', action: 'leave' }]
      : [
        { label: 'Continue ▸', action: 'continue' },
        { label: 'Skip intro', action: 'leave' },
      ];
  }
  // Three choices always (GPT three-block dialogue): press on,
  // ask / check the map, or leave — 1/2/3, arrows, click, E.
  if (!last) {
    return [
      { label: 'Continue ▸', action: 'continue' },
      { label: 'Ask about the road', action: 'route' },
      { label: 'Take your leave', action: 'leave' },
    ];
  }
  return [
    { label: 'Ask about the road', action: 'route' },
    { label: 'Open the map', action: 'map' },
    { label: dlg.kind === 'sign' ? 'Close' : 'Take your leave', action: 'leave' },
  ];
}

export function dialogueChoiceIndex(dlg) {
  const choices = dialogueChoices(dlg);
  if (!choices.length) return 0;
  // Default to the safe option (continue / leave) so plain E-mashing
  // through a conversation never opens panels by accident.
  const idx = dlg.choiceIndex ?? (dlg.kind === 'opening' ? 0 : choices.length - 1);
  return Math.max(0, Math.min(choices.length - 1, idx));
}

export function moveDialogueChoice(state, dir) {
  const dlg = state.quest.dialogue;
  if (!dlg) return false;
  const choices = dialogueChoices(dlg);
  dlg.choiceIndex = (dialogueChoiceIndex(dlg) + dir + choices.length) % choices.length;
  return true;
}

export function chooseDialogue(state, idx) {
  const q = state.quest;
  const dlg = q.dialogue;
  if (!dlg) return false;
  const choices = dialogueChoices(dlg);
  const choice = choices[idx ?? dialogueChoiceIndex(dlg)] || choices[choices.length - 1];
  if (choice.action === 'continue' && dlg.index < dlg.lines.length - 1) {
    dlg.index += 1;
    dlg.choiceIndex = undefined;
  } else if (choice.action === 'route') {
    q.dialogue = null;
    q.showRouteChoice = true;
  } else if (choice.action === 'map') {
    q.dialogue = null;
    state.mapOpen = true;
  } else {
    q.dialogue = null;
  }
  return true;
}

// Opening visual-novel scene (zhi): pressing Start Game does not drop
// you straight into the world — townsfolk from the five towns take
// turns telling the Salt Isle story (English), NPC portrait top-left,
// surveyor on the right, then play begins. Skippable at any line.
export function startOpeningDialogue(state) {
  const byName = (name) => state.world.npcs.find((n) => n.name === name);
  // One teller per town, Elder Maren opens and closes the tale.
  // Long story sentences split across consecutive dialogue lines
  // (same teller) so no line overflows the dialogue box.
  const script = [
    ['Maren', STORY_EN[0]],
    ['Sella', STORY_EN[1]],
    ['Ivo', 'This land was called the Salt Isle in old times. At the spring equinox they sacrificed to the sea;'],
    ['Ivo', 'salt officials held the permits, and the salt-making households delivered their salt. Tide-signals and tower-lights stood by the Five Phases.'],
    ['Runa', 'Now Grain Rain brings no rain, and Frost’s Descent brings rain instead; the seasons hang upside down.'],
    ['Runa', 'Every ninety-five breaths a storm must come, and every traveller is slowed.'],
    ['Zara', 'On the register, the vermilion seal of the old salt permit has not faded.'],
    ['Zara', 'Eight landmarks answer in secret to the Eight Trigrams; twenty-four crystals accord with the twenty-four solar terms.'],
    ['Maren', STORY_EN[5]],
    ['Maren', STORY_EN[6]],
  ];
  const tellers = script.map(([name]) => byName(name)).filter(Boolean);
  state.quest.dialogue = {
    kind: 'opening',
    speaker: 'Elder Maren',
    speakers: tellers.map((n) => (n.elder ? `Elder ${n.name}` : n.name)),
    npcs: tellers,
    lines: script.map(([, line]) => line),
    index: 0,
    choiceIndex: 0,
  };
  return state.quest.dialogue;
}

export function showBanner(state, title, sub, seconds = 3.4, kicker = 'WORLD RULE') {
  state.quest.banner = { title, sub, kicker, until: state.time + seconds };
}

export function talkToElder(state) {
  const q = state.quest;
  if (q.stage === 'meet-elder') {
    q.stage = 'light-towers';
    q.startedAt = state.time;
    q.dialogue = {
      speaker: 'Elder Maren',
      lines: [
        'Surveyor. Five towers stand in the towns, and all five have gone dark. Our map went with them.',
        'Follow the old route: Frostwatch in the snowfields, Saltspire in the meadow, Dunewatch in the dunes, Pinewatch in the pines — Brinewatch on the salt coast last.',
        'When the fifth light burns at the harbour, sail west to Fairy Isle. Its pagoda is the sixth tower — light it, and the map closes.',
        'Take Bramble from the stable, or the skiff at Mirror Lake. Roads are faster than fields.',
      ],
      index: 0,
    };
    showBanner(state, 'QUEST UPDATED', BANNER_LINES.quest);
  } else if (q.stage === 'sail-fairy-isle' || q.stage === 'fairy-isle-finale') {
    q.dialogue = {
      speaker: 'Elder Maren',
      lines: [
        'Five towers burn, and their light points west — past the reefs, to the sixth tower on Fairy Isle.',
        'Take the harbour skiff from Brinehaven pier. Hold the buoyed lane; off-lane sea is storm water.',
        'Climb to the pagoda and light the sixth tower, surveyor. Close the map where the tide began.',
      ],
      index: 0,
    };
  } else if (q.stage === 'light-towers') {
    // Progress first, then her five-line story dialogue.
    const elder = state.world.npcs.find((n) => n.elder);
    const dlg = dialogueForNpc(elder);
    dlg.lines = [`${q.litTowers.size} of six beacons burn. The map is remembering itself.`, ...dlg.lines];
    dlg.speakers = ['Elder Maren', ...dlg.speakers];
    q.dialogue = dlg;
  } else {
    const elder = state.world.npcs.find((n) => n.elder);
    const dlg = dialogueForNpc(elder);
    dlg.lines = ['The continent knows its own name again. Thank you.', ...dlg.lines];
    dlg.speakers = ['Elder Maren', ...dlg.speakers];
    q.dialogue = dlg;
  }
}

export function lightTower(state, tower) {
  const q = state.quest;
  if (q.litTowers.has(tower.id)) return false;
  if (q.stage === 'meet-elder') {
    showBanner(state, tower.name.toUpperCase(), 'Dark. Elder Maren in Saltmere holds the survey charter.');
    return false;
  }
  const expected = TOWER_ORDER[q.litTowers.size];
  if (tower.id !== expected) {
    const next = TOWERS.find((t) => t.id === expected);
    showBanner(state, 'ROUTE ORDER 路线顺序',
      `${ROUTE_LABEL} — ${next ? next.name : 'Fairy Isle'} comes before ${tower.name}.`, 4);
    return false;
  }
  q.litTowers.add(tower.id);
  state.bursts.push({ x: tower.x, y: tower.y - 120, t: 0, color: tower.banner });
  if (q.litTowers.size >= TOWERS.length) {
    q.stage = 'sail-fairy-isle';
    showBanner(state, 'FIVE TOWERS LIT — THE SIXTH ANSWERS', BANNER_LINES.allLit, 5.5, 'FAIRY ISLE 仙岛 · 第六塔');
  } else {
    const region = TOWER_REGIONS.find((r) => r.tower === tower.id);
    showBanner(state, `${tower.short.toUpperCase()} LIT ${String(q.litTowers.size).padStart(2, '0')}/06`,
      `${region ? region.name : tower.short} surveyed — press M for the chart. ${BANNER_LINES.towerLit}`,
      3.4, q.litTowers.size >= 2 ? 'BEAM NETWORK OPEN' : 'SURVEY PROGRESS');
  }
  return true;
}

// Region discovery: entering a town or a new biome fades its name in
// and banks +25 survey points — the map filling in, quantified.
const BIOME_NAMES = {
  forest: 'Pine Forest', meadow: 'Saltmeadow', desert: 'Dune Sea',
  snow: 'Snowfields', beach: 'Salt Coast', shore: 'Salt Coast',
  grass: 'Green Lowlands', ocean: 'Open Sea', lake: 'Mirror Lake',
  river: 'The River', mountain: 'Crown Highlands',
};
export function checkRegions(state) {
  const q = state.quest;
  const p = state.player;
  let id = null, name = null;
  for (const town of TOWNS) {
    if (dist(p.x, p.y, town.x, town.y) < 210) { id = `town:${town.id}`; name = town.name; break; }
  }
  if (!id) {
    const biome = biomeAt(p.x, p.y);
    id = `biome:${biome}`; name = BIOME_NAMES[biome] || biome;
  }
  if (id && !q.visitedRegions.has(id)) {
    q.visitedRegions.add(id);
    q.regionToast = { name, points: 25, until: state.time + 3.2 };
    state.events.push('discover');
  }
}

// Route decision, quantified like the strong entries do it: every
// objective offers a road route vs a beam/boat shortcut with distance,
// time, squall risk and reward stated before you commit.
export function routeOptions(state) {
  const obj = currentObjective(state);
  const p = state.player;
  const meters = Math.max(1, Math.round(dist(p.x, p.y, obj.x, obj.y) / 5));
  const squallIn = Math.max(0, 77 - (state.time % 95));
  const roadMin = Math.max(1, Math.round(meters / 42));
  const lit = state.quest.litTowers.size;
  return [
    {
      name: 'COAST ROAD', dist: `${meters} m`, time: `~${roadMin} min ride`,
      risk: squallIn < 25 ? `squall in ${Math.round(squallIn)}s — roads hold speed` : 'low — road bonus all the way',
      reward: 'crystals + landmarks en route',
    },
    {
      name: lit >= 2 ? 'BEAM NETWORK (T)' : 'MIRROR LAKE SKIFF',
      dist: lit >= 2 ? `${lit}/5 towers linked` : 'dock east of Saltmere',
      time: lit >= 2 ? 'instant, 30 stamina' : `~${Math.max(1, Math.round(meters / 68))} min sail`,
      risk: lit >= 2 ? 'none — but skips the ground' : 'high in squall — skiff slows most',
      reward: lit >= 2 ? 'arrive fresh for the climb' : 'lake crystals, surveyed water',
    },
  ];
}


export function checkDiscoveries(state) {
  const q = state.quest;
  checkRegions(state);
  // Fairy Isle finale (zhi: 仙岛入主线,点亮五塔后航行仙岛终章):
  // landing on the island opens the last climb; reaching the
  // pagoda on foot closes the survey and triggers the ending.
  if (q.stage === 'sail-fairy-isle' && islandFactor(state.player.x, state.player.y) < 1.25) {
    q.stage = 'fairy-isle-finale';
    showBanner(state, 'FAIRY ISLE 仙岛 · 第六塔', 'The last page of the map — climb to the pagoda and light the sixth tower.', 5, 'FINALE 终章');
    state.events.push('discover');
  } else if (q.stage === 'fairy-isle-finale' && state.player.mode === 'foot') {
    const pagoda = LANDMARKS.find((lm) => lm.id === 'gullrock');
    if (dist(state.player.x, state.player.y, pagoda.x, pagoda.y) < 170) {
      q.stage = 'complete';
      q.sixthLit = true;
      q.finishedAt = state.time;
      state.bursts.push({ x: pagoda.x, y: pagoda.y - 160, t: 0, color: '#F2B33D' });
      state.screen = 'ending';
    }
  }
  for (const lm of LANDMARKS) {
    if (q.discovered.has(lm.id)) continue;
    if (dist(state.player.x, state.player.y, lm.x, lm.y) < TUNING.discoverRadius) {
      q.discovered.add(lm.id);
      showBanner(state, 'LANDMARK DISCOVERED', `${lm.name} ${q.discovered.size}/${LANDMARKS.length} — ${BANNER_LINES.landmark}`);
      state.events.push('discover');
    }
  }
  for (const crystal of state.world.crystals) {
    if (crystal.taken) continue;
    if (dist(state.player.x, state.player.y, crystal.x, crystal.y) < 44) {
      crystal.taken = true;
      q.crystals += 1;
      if (q.crystals % 6 === 0) {
        showBanner(state, 'CRYSTAL UPGRADE', `${q.crystals}/${CRYSTAL_TOTAL} stamina +25, stride +6% — ${BANNER_LINES.crystal}`, 3.2);
      } else {
        showBanner(state, 'SALT CRYSTAL', `${q.crystals}/${CRYSTAL_TOTAL} — ${BANNER_LINES.crystal}`, 2.2);
      }
      state.events.push('crystal');
    }
  }
}

// Crystal upgrades: every 6 salt crystals permanently widen the
// surveyor's stamina and stride — wandering literally makes you faster.
export function crystalTier(state) { return Math.floor(state.quest.crystals / 6); }
export function staminaCap(state) { return 100 + crystalTier(state) * 25; }
export function strideBonus(state) { return 1 + crystalTier(state) * 0.06; }

// The lit towers form a survey network: stand at any lit tower and
// press T to ride its light-beam to the next lit tower (costs stamina,
// so the network is a resource, not a free teleport menu).
export function fastTravel(state) {
  const lit = TOWERS.filter((t) => state.quest.litTowers.has(t.id));
  if (lit.length < 2) { showBanner(state, 'NO NETWORK YET', 'Light two towers to open beam travel (T).', 2.4); return false; }
  const p = state.player;
  const here = lit.find((t) => dist(p.x, p.y, t.x, t.y) < 140);
  if (!here) { showBanner(state, 'BEAM TRAVEL', 'Stand at a lit tower, then press T.', 2.4); return false; }
  if (p.stamina < 30) { showBanner(state, 'TOO WINDED', 'Beam travel costs 30 stamina.', 2.4); return false; }
  const next = lit[(lit.indexOf(here) + 1) % lit.length];
  p.stamina -= 30;
  state.bursts.push({ x: p.x, y: p.y - 60, t: 0, color: here.banner });
  p.x = next.x + 70; p.y = next.y + 46; p.vx = 0; p.vy = 0; p.moveTarget = null;
  if (p.mode === 'beast') { state.vehicles.beast.x = p.x; state.vehicles.beast.y = p.y; }
  state.camera.x = p.x; state.camera.y = p.y;
  state.bursts.push({ x: next.x, y: next.y - 120, t: 0, color: next.banner });
  showBanner(state, 'BEAM TRAVEL', `${here.short} → ${next.short} ${lit.length}/5 — ${BANNER_LINES.beam}`, 2.8);
  state.events.push('tower');
  return true;
}

// End-of-survey settlement: a quantified grade, not just a banner.
export function surveyScore(state) {
  const q = state.quest;
  const seconds = q.finishedAt !== null && q.finishedAt !== undefined
    ? Math.max(1, q.finishedAt - (q.startedAt || 0)) : null;
  const points = q.litTowers.size * 1000 + (q.stage === 'complete' ? 1500 : 0) + q.discovered.size * 250 + q.crystals * 60
    + (q.visitedRegions ? q.visitedRegions.size * 25 : 0)
    + (seconds ? Math.max(0, 1800 - Math.round(seconds)) : 0);
  const grade = points >= 11800 ? 'S — Master Surveyor' : points >= 10000 ? 'A — Chief Cartographer'
    : points >= 8200 ? 'B — Road Warden' : 'C — Apprentice Surveyor';
  return { points, grade, seconds };
}

export function surveyPercent(state) {
  const q = state.quest;
  const towerPart = (q.litTowers.size + (q.sixthLit ? 1 : 0)) / (TOWERS.length + 1);
  const landmarkPart = q.discovered.size / LANDMARKS.length;
  return Math.round((towerPart * 0.75 + landmarkPart * 0.25) * 100);
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const WORLD_SIZE_LABEL = `${WORLD.w} x ${WORLD.h}`;
