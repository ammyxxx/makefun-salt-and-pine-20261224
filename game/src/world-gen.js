// The continent of Salt & Pine: hand-placed towns, towers and roads over
// seeded terrain. Everything the map, minimap and collision need comes
// from the functions in this file, so they can never disagree.
import { makeRng, valueNoise, clamp, dist } from './random.js';

export const WORLD = { w: 2600, h: 1700 };

// Five towns, five unmistakable identities: whitewashed salt coast,
// golden flower meadow, dark pine hollow, blue-white snow camp and
// orange adobe dunes. Roof, wall and plaza colours never repeat.
export const TOWNS = [
  { id: 'brinehaven', name: 'Brinehaven', x: 480, y: 1180, houses: 8, biome: 'beach',
    roof: '#d94f3d', roofs: ['#d94f3d', '#c8452c', '#e0664a'],
    walls: ['#ffffff', '#f4f7f5', '#eaf2f0'], plaza: ['#fdf6e0', '#f2e3ba'], plazaRing: '#1f7a8c' },
  { id: 'saltmere', name: 'Saltmere', x: 1280, y: 920, houses: 10, biome: 'meadow',
    roof: '#b3542e', roofs: ['#b3542e', '#c96a35', '#a8432f'],
    walls: ['#f7ecd4', '#f3e2c2', '#fbeecb'], plaza: ['#f0dcb0', '#dcc28e'], plazaRing: '#c98a3d' },
  { id: 'pinehollow', name: 'Pine Hollow', x: 650, y: 700, houses: 7, biome: 'forest',
    roof: '#2e5c40', roofs: ['#2e5c40', '#274f37', '#356848'],
    walls: ['#8a6238', '#7a5230', '#96754e'], plaza: ['#6d5a3a', '#57462c'], plazaRing: '#18352F' },
  { id: 'frostcamp', name: 'Frostcamp', x: 1990, y: 560, houses: 6, biome: 'snow',
    roof: '#3d6b96', roofs: ['#3d6b96', '#4a7bab', '#33597e'],
    walls: ['#cfd8de', '#bcc9d2', '#dde6ea'], plaza: ['#eef6fa', '#cfe4f0'], plazaRing: '#5aa7d6' },
  { id: 'dunecamp', name: 'Dunecamp', x: 2070, y: 1340, houses: 6, biome: 'desert',
    roof: '#d97b2f', roofs: ['#d97b2f', '#c96a24', '#e88f3d'],
    walls: ['#e8c39a', '#dfb47e', '#f0d0a4'], plaza: ['#f0d49a', '#e0b978'], plazaRing: '#b3542e' },
];

export const TOWERS = [
  { id: 'brinewatch', name: 'Brinewatch Tower', short: 'Brinewatch', x: 380, y: 990, banner: '#ef6f53' },
  { id: 'pinewatch', name: 'Pinewatch Tower', short: 'Pinewatch', x: 800, y: 370, banner: '#2e8b6e' },
  { id: 'saltspire', name: 'Saltspire Tower', short: 'Saltspire', x: 1245, y: 600, banner: '#f2b33d' },
  { id: 'frostwatch', name: 'Frostwatch Tower', short: 'Frostwatch', x: 2290, y: 330, banner: '#5aa7d6' },
  { id: 'dunewatch', name: 'Dunewatch Tower', short: 'Dunewatch', x: 2290, y: 1470, banner: '#d97b2f' },
];

export const LANDMARKS = [
  { id: 'lighthouse', name: 'Salt Lighthouse', x: 330, y: 1110, kind: 'lighthouse' },
  { id: 'giantpine', name: 'The Giant Pine', x: 520, y: 440, kind: 'giantpine' },
  { id: 'windmill', name: 'Old Windmill', x: 1040, y: 790, kind: 'windmill' },
  { id: 'whalebone', name: 'Whalebone Arch', x: 580, y: 1450, kind: 'whalebone' },
  { id: 'mirrorlake', name: 'Mirror Lake', x: 1960, y: 1040, kind: 'lake' },
  { id: 'crystalcave', name: 'Crystal Cave', x: 1795, y: 765, kind: 'cave' },
  { id: 'oasis', name: 'Oasis of Reeds', x: 2400, y: 1230, kind: 'oasis' },
  { id: 'crownpeak', name: 'Crown Peak', x: 2450, y: 170, kind: 'peak' },
];

export const RIVER = [
  [1630, -60], [1570, 280], [1670, 610], [1510, 900],
  [1590, 1200], [1430, 1500], [1490, 1760],
];

export const ROADS = [
  // Brinehaven -> Saltmere (the coast road)
  [[480, 1180], [720, 1085], [990, 985], [1280, 920]],
  // Brinehaven -> Pine Hollow -> Pinewatch
  [[480, 1180], [530, 940], [650, 700], [735, 520], [800, 370]],
  // Saltmere -> Pinewatch (forest road)
  [[1280, 920], [1090, 765], [920, 565], [800, 370]],
  // Saltmere -> Saltspire
  [[1280, 920], [1265, 760], [1245, 600]],
  // Saltmere -> Frostcamp -> Frostwatch (crosses the river on a bridge)
  [[1280, 920], [1510, 885], [1760, 700], [1990, 560], [2160, 440], [2290, 330]],
  // Saltmere -> Dunecamp -> Dunewatch (bridge, then the lake shore)
  [[1280, 920], [1520, 1045], [1810, 1190], [2070, 1340], [2290, 1470]],
  // spur to the Mirror Lake dock
  [[1810, 1190], [1790, 1075]],
  // spur to Brinewatch
  [[480, 1180], [425, 1080], [380, 990]],
];

export const LAKE = { x: 1960, y: 1040, rx: 305, ry: 195 };
export const DOCK = { x: 1795, y: 1040 };
export const STABLE = { x: 1375, y: 995 };
export const START = { x: 1235, y: 965 };
export const ELDER = { x: 1295, y: 888, name: 'Elder Maren' };

export function coastX(y) {
  return 305 + 75 * Math.sin(y * 0.0042 + 1.2) + 30 * Math.sin(y * 0.011);
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}

export function polylineDistance(px, py, line) {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    best = Math.min(best, segmentDistance(px, py, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]));
  }
  return best;
}

export function roadDistance(x, y) {
  let best = Infinity;
  for (const road of ROADS) best = Math.min(best, polylineDistance(x, y, road));
  return best;
}

export function riverDistance(x, y) {
  return polylineDistance(x, y, RIVER);
}

export function lakeFactor(x, y) {
  const dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
  return Math.sqrt(dx * dx + dy * dy);
}

export function biomeAt(x, y) {
  if (x < coastX(y)) return 'ocean';
  if (lakeFactor(x, y) < 1) return 'lake';
  if (riverDistance(x, y) < 36) return 'river';
  const n = valueNoise(x / 260, y / 260, 11) - 0.5;
  if (x < coastX(y) + 58) return 'beach';
  if (lakeFactor(x, y) < 1.14 || riverDistance(x, y) < 56) return 'shore';
  const snowScore = (x - 1720) / 520 + (740 - y) / 520 + n * 0.9;
  if (snowScore > 0.62) return 'snow';
  const desertScore = (x - 1620) / 560 + (y - 1120) / 520 + n * 0.9;
  if (desertScore > 0.66) return 'desert';
  const forestScore = (1180 - x) / 620 + (860 - y) / 620 + n * 1.1;
  if (forestScore > 0.72) return 'forest';
  if (valueNoise(x / 340, y / 340, 23) > 0.62) return 'meadow';
  return 'grass';
}

export const WATER_BIOMES = new Set(['ocean', 'lake', 'river']);

export function terrainAt(x, y) {
  const biome = biomeAt(x, y);
  const water = WATER_BIOMES.has(biome);
  const road = roadDistance(x, y);
  const onRoad = road < 30;
  const onBridge = water && road < 34;
  let speed = 1;
  if (onRoad && !water) speed = 1.18;            // roads reward route choice
  else if (biome === 'desert' || biome === 'snow') speed = 0.74;
  else if (biome === 'forest') speed = 0.9;
  else if (biome === 'beach' || biome === 'shore') speed = 0.92;
  return { biome, water, onRoad, onBridge, roadDist: road, speed };
}

export function isWalkable(x, y) {
  if (x < 24 || y < 24 || x > WORLD.w - 24 || y > WORLD.h - 24) return false;
  const t = terrainAt(x, y);
  return !t.water || t.onBridge;
}

export function isSailable(x, y) {
  if (x < 24 || y < 24 || x > WORLD.w - 24 || y > WORLD.h - 24) return false;
  return terrainAt(x, y).water;
}

// Bridges sit where a road crosses the river; found once, drawn as planks.
export function findBridges() {
  const bridges = [];
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const steps = Math.ceil(dist(ax, ay, bx, by) / 14);
      let run = null;
      for (let s = 0; s <= steps; s++) {
        const x = ax + (bx - ax) * (s / steps), y = ay + (by - ay) * (s / steps);
        const wet = riverDistance(x, y) < 52;
        if (wet && !run) run = { x0: x, y0: y, x1: x, y1: y };
        if (run) { run.x1 = x; run.y1 = y; }
        if (!wet && run) { bridges.push(run); run = null; }
      }
      if (run) bridges.push(run);
    }
  }
  return bridges.filter((b) => dist(b.x0, b.y0, b.x1, b.y1) > 30);
}

// Every townsfolk reads at a glance: job, hat, hair, skin, prop.
// look = {skin, hair, hairStyle, hat, beard, glasses, prop, trim, build}
const NPC_DEFS = [
  ['Maren', 'saltmere', '#7a4a8c', 'The five towers, surveyor. Light them all and the continent is ours again.',
    { skin: '#c98a5e', hair: '#e8e2d4', hairStyle: 'bun', hat: 'hood', glasses: true, prop: 'staff', trim: '#c39bd3', build: 0.94 }],
  ['Bram', 'saltmere', '#b3542e', 'Bramble the land-beast is saddled by the stable. Roads are faster than fields.',
    { skin: '#eebd93', hair: '#4a2e1a', hairStyle: 'short', hat: 'flatcap', beard: '#4a2e1a', prop: 'hammer', trim: '#6d4a2a', apron: '#7a5230', build: 1.18 }],
  ['Sella', 'brinehaven', '#1f7a8c', 'Brinewatch first, if you ask me. Mind the gulls on the coast road.',
    { skin: '#8a5a3b', hair: '#1c1c22', hairStyle: 'braid', hat: 'souwester', prop: 'rod', trim: '#f2b33d', build: 0.92 }],
  ['Old Fen', 'brinehaven', '#33597e', 'A skiff waits at Mirror Lake dock. Sail it, do not walk the long shore.',
    { skin: '#f2c49b', hair: '#d8d8d8', hairStyle: 'bald', hat: 'sailor', beard: '#e8e8e8', prop: 'lantern', trim: '#d94f3d', build: 1.02 }],
  ['Ivo', 'pinehollow', '#274f37', 'Pinewatch beacon used to shine through the whole forest. Bring it back.',
    { skin: '#eebd93', hair: '#2c2c34', hairStyle: 'long', hat: 'hood', prop: 'bow', trim: '#8a6238', build: 0.96 }],
  ['Pell', 'pinehollow', '#8a6d2e', 'Salt crystals grow off the roads. Twenty-four of them, the old count says.',
    { skin: '#6b4226', hair: '#1c1c22', hairStyle: 'curly', hat: 'mushroom', prop: 'basket', trim: '#d94f3d', build: 0.88 }],
  ['Runa', 'frostcamp', '#4a7bab', 'Snow slows your boots. Ride, or take the Frostcamp road.',
    { skin: '#f7d7b8', hair: '#c96a35', hairStyle: 'braid', hat: 'furhood', prop: 'pick', trim: '#ffffff', build: 0.94 }],
  ['Kett', 'frostcamp', '#5d4a6b', 'Crown Peak watches Frostwatch. On a clear morning you can see both.',
    { skin: '#c98a5e', hair: '#2c2c34', hairStyle: 'mohawk', hat: 'headlamp', beard: '#2c2c34', prop: 'hammer', trim: '#f2b33d', apron: '#4a4a52', build: 1.22 }],
  ['Zara', 'dunecamp', '#c9452c', 'Dunes eat stamina. The Oasis of Reeds is worth the detour.',
    { skin: '#8a5a3b', hair: '#1c1c22', hairStyle: 'long', hat: 'scarf', prop: 'satchel', trim: '#1f9e8c', build: 0.95 }],
  ['Milo', 'dunecamp', '#d97b2f', 'Dunewatch last, at dusk. Trust me, surveyor.',
    { skin: '#eebd93', hair: '#6d4a2a', hairStyle: 'short', hat: 'straw', prop: 'scroll', trim: '#1f7a8c', build: 0.9 }],
];

export function buildWorld(seed = 20261224) {
  const rng = makeRng(seed);
  const world = {
    trees: [], rocks: [], houses: [], decor: [], crystals: [],
    npcs: [], animals: [], mountains: [], lamps: [], signs: [],
    bridges: findBridges(), blockers: [],
  };
  const clearOfRoad = (x, y, pad) => roadDistance(x, y) > pad;
  const clearOfPlaces = (x, y, pad) =>
    TOWNS.every((t) => dist(x, y, t.x, t.y) > pad) &&
    TOWERS.every((t) => dist(x, y, t.x, t.y) > pad * 0.7);

  // Mountains: a snow range in the north-east, hills elsewhere.
  const peaks = [
    [2380, 150, 150], [2520, 260, 130], [2240, 180, 115], [2470, 430, 120],
    [2130, 300, 95], [2560, 560, 110], [2060, 170, 85], [2330, 560, 90],
    [1080, 180, 80], [1420, 240, 75], [620, 150, 70],
  ];
  for (const [x, y, s] of peaks) {
    world.mountains.push({ x, y, s, snow: x > 1900 });
    world.blockers.push({ x, y: y + s * 0.18, r: s * 0.52 });
  }

  // Houses ring each town square, fronts facing the plaza.
  for (const town of TOWNS) {
    for (let i = 0; i < town.houses; i++) {
      for (let tries = 0; tries < 24; tries++) {
        const ang = (i / town.houses) * Math.PI * 2 + rng() * 0.5;
        const rad = 105 + rng() * 95;
        const x = town.x + Math.cos(ang) * rad;
        const y = town.y + Math.sin(ang) * rad * 0.78;
        if (!isWalkable(x, y) || !clearOfRoad(x, y, 62)) continue;
        if (world.houses.some((h) => dist(x, y, h.x, h.y) < 92)) continue;
        const house = {
          x, y, w: 58 + rng() * 26, h: 46 + rng() * 18,
          roof: town.roofs[Math.floor(rng() * town.roofs.length)],
          wall: town.walls[Math.floor(rng() * town.walls.length)],
          style: town.id,
          chimney: rng() > 0.45, seed: rng(),
        };
        world.houses.push(house);
        world.blockers.push({ x, y: y + 6, r: 40 });
        break;
      }
    }
    world.lamps.push({ x: town.x - 52, y: town.y - 30 }, { x: town.x + 52, y: town.y + 34 });
  }

  // Vegetation is biome-locked so a screenshot names its region:
  // dark tall pines in the forest, snow-loaded blue pines, blossom
  // trees over the meadow, palms only on the salt coast, cacti in
  // the dunes (palms survive at the oasis landmark only).
  for (let i = 0; i < 3400 && world.trees.length < 560; i++) {
    const x = 60 + rng() * (WORLD.w - 120);
    const y = 60 + rng() * (WORLD.h - 120);
    let biome = biomeAt(x, y);
    if (WATER_BIOMES.has(biome) || !clearOfRoad(x, y, 58) || !clearOfPlaces(x, y, 150)) continue;
    // Town-edge vegetation follows the town's biome (matches the
    // painted ground disc), so no green round trees in the snow camp
    // and blossom, not plain green, around Saltmere.
    for (const town of TOWNS) {
      if (Math.hypot(x - town.x, (y - town.y) * 1.25) < 440) { biome = town.biome; break; }
    }
    const density = { forest: 0.92, grass: 0.16, meadow: 0.24, snow: 0.42, beach: 0.32, shore: 0.2, desert: 0.34 }[biome] ?? 0.16;
    if (rng() > density) continue;
    const kind = biome === 'forest' ? 'darkpine'
      : biome === 'snow' ? 'snowpine'
      : biome === 'desert' ? 'cactus'
      : biome === 'beach' ? 'palm'
      : biome === 'meadow' ? 'blossom' : 'round';
    const tree = { x, y, kind, s: 0.6 + rng() * 0.42, seed: rng(), snow: biome === 'snow' };
    world.trees.push(tree);
    world.blockers.push({ x, y: y + 4, r: 11 });
  }

  for (let i = 0; i < 700 && world.rocks.length < 130; i++) {
    const x = 60 + rng() * (WORLD.w - 120), y = 60 + rng() * (WORLD.h - 120);
    const biome = biomeAt(x, y);
    if (WATER_BIOMES.has(biome) || !clearOfRoad(x, y, 40)) continue;
    const rock = { x, y, s: 0.6 + rng() * 1.1, seed: rng(), snow: biome === 'snow' };
    world.rocks.push(rock);
    if (rock.s > 0.95) world.blockers.push({ x, y, r: 15 * rock.s });
  }

  // Ground decor, biome-locked and dense enough to read at zoom:
  // shells/starfish, flower drifts, mushrooms/ferns, ice shards,
  // bones/tumbleweed. Extra rings around each town so the plaza
  // edge already announces the region.
  for (let i = 0; i < 2400; i++) {
    const x = 40 + rng() * (WORLD.w - 80), y = 40 + rng() * (WORLD.h - 80);
    const biome = biomeAt(x, y);
    if (WATER_BIOMES.has(biome)) continue;
    world.decor.push({ x, y, biome, seed: rng() });
  }
  for (const town of TOWNS) {
    for (let i = 0; i < 90; i++) {
      const ang = rng() * Math.PI * 2, rad = 120 + rng() * 260;
      const x = town.x + Math.cos(ang) * rad, y = town.y + Math.sin(ang) * rad * 0.8;
      if (!isWalkable(x, y)) continue;
      world.decor.push({ x, y, biome: town.biome, seed: rng() });
    }
  }

  // Salt crystals hide off-road to reward wandering.
  for (let i = 0; i < 3000 && world.crystals.length < 24; i++) {
    const x = 90 + rng() * (WORLD.w - 180), y = 90 + rng() * (WORLD.h - 180);
    if (!isWalkable(x, y) || roadDistance(x, y) < 90) continue;
    if (world.crystals.some((c) => dist(x, y, c.x, c.y) < 170)) continue;
    world.crystals.push({ id: world.crystals.length, x, y, taken: false, seed: rng() });
  }

  for (const [name, townId, color, line, look] of NPC_DEFS) {
    const town = TOWNS.find((t) => t.id === townId);
    world.npcs.push({
      name, color, line, look, homeX: town.x, homeY: town.y,
      x: town.x + (rng() - 0.5) * 150, y: town.y + (rng() - 0.5) * 110,
      tx: 0, ty: 0, wait: rng() * 3, facing: 1, phase: rng() * 9, elder: name === 'Maren',
    });
  }
  const elder = world.npcs[0];
  elder.x = ELDER.x; elder.y = ELDER.y; elder.homeX = ELDER.x; elder.homeY = ELDER.y;

  const animalKinds = [
    ['deer', 520, 520], ['deer', 950, 430], ['deer', 700, 900],
    ['goat', 2050, 420], ['goat', 2210, 500], ['sheep', 1150, 1080],
    ['sheep', 1400, 760], ['gull', 420, 1060], ['gull', 520, 1280], ['fox', 1680, 820],
  ];
  for (const [kind, x, y] of animalKinds) {
    world.animals.push({ kind, x, y, homeX: x, homeY: y, tx: x, ty: y, wait: rng() * 2, facing: 1, phase: rng() * 9 });
  }

  world.signs = [
    { x: 1215, y: 875, text: 'Saltmere crossroads — every road starts here.' },
    { x: 560, y: 1120, text: 'Coast road north to Pine Hollow, east to Saltmere.' },
    { x: 1545, y: 845, text: 'River bridge. Frostcamp and Frostwatch beyond.' },
    { x: 1565, y: 1095, text: 'Mirror Lake dock south-east. The skiff is free to surveyors.' },
    { x: 848, y: 492, text: 'Pinewatch Tower. Mind the roots.' },
  ];

  for (const tower of TOWERS) world.blockers.push({ x: tower.x, y: tower.y + 8, r: 36 });
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lighthouse' || lm.kind === 'windmill' || lm.kind === 'cave' || lm.kind === 'giantpine') {
      world.blockers.push({ x: lm.x, y: lm.y + 8, r: 30 });
    }
  }
  return world;
}
