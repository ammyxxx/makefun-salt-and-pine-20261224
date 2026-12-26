// The continent of Salt & Pine: hand-placed towns, towers and roads over
// seeded terrain. Everything the map, minimap and collision need comes
// from the functions in this file, so they can never disagree.
import { makeRng, valueNoise, clamp, dist } from './random.js';

// Seventh pass (zhi: one screen showed half the map): the continent
// doubled to 5200x3400, towns/towers/landmarks pulled apart with real
// wilderness, extra roads, a second river and a second lake between
// them, and content scaled with the area so density never thins.
export const WORLD = { w: 6400, h: 3400 };
// West sea expansion (zhi: 地图扩大,陆地到仙岛距离拉远): the whole
// mainland sits 1200 east of its old coordinates, Fairy Isle stays
// in the far west sea, so the crossing is a real voyage, not a hop.
export const MAINLAND_DX = 1200;
export const CRYSTAL_TOTAL = 48;

// Five towns, five Chinese vernacular settlements (zhi: 以中国民居
// 为底) — Jiaodong sea-grass stone houses in a shore strip, Mongolian
// gers ringed round a well with every door south, north-east log
// mukeleng along forest lanes, north-east courtyard compounds sitting
// north and facing south, and Xinjiang ayiwang earthen flat-roof
// blocks on narrow alleys. Roof, wall and plaza colours never repeat.
export const TOWNS = [
  { id: 'brinehaven', name: 'Brinehaven', x: 960, y: 2360, houses: 6, biome: 'beach',
    roof: '#6B6B3F', roofs: ['#6B6B3F', '#5D6338', '#7A7A48'],
    walls: ['#9A8F7D', '#8A7E6B', '#A79B86'], plaza: ['#E8DCC0', '#D8C69C'], plazaRing: '#1F7A8C' },
  { id: 'saltmere', name: 'Saltmere', x: 2560, y: 1840, houses: 14, biome: 'meadow',
    roof: '#F2EAD8', roofs: ['#F2EAD8', '#EDE0C8', '#F7F1E2'],
    walls: ['#F5EFE0', '#EFE4CC', '#FAF5E8'], plaza: ['#EAD9AC', '#DCC28E'], plazaRing: '#C9452C' },
  { id: 'pinehollow', name: 'Pine Hollow', x: 1180, y: 980, houses: 12, biome: 'forest',
    roof: '#6B4E2E', roofs: ['#6B4E2E', '#5D6338', '#7A5A36'],
    walls: ['#8A6238', '#7A5230', '#96754E'], plaza: ['#8A7350', '#6D5A3A'], plazaRing: '#18352F' },
  { id: 'frostcamp', name: 'Frostcamp', x: 4420, y: 720, houses: 12, biome: 'snow',
    roof: '#5A6B7A', roofs: ['#5A6B7A', '#4E5E6E', '#687888'],
    walls: ['#C8B49A', '#BBA888', '#D4C2A6'], plaza: ['#EEF6FA', '#CFE4F0'], plazaRing: '#5AA7D6' },
  { id: 'dunecamp', name: 'Dunecamp', x: 4480, y: 2920, houses: 12, biome: 'desert', // south of Mirror Lake: north row on land, not in the water
    roof: '#D9B98A', roofs: ['#D9B98A', '#CEAA76', '#E4C69A'],
    walls: ['#E0BE92', '#D4AE7E', '#EAC9A0'], plaza: ['#F0D49A', '#E0B978'], plazaRing: '#1F9E8C' },
];

// Hand-planned settlement layouts, offsets from each town centre:
// [dx, dy, frontYaw, footprintW, footprintD]. Front yaw: 0 = door
// faces south (+y), -PI/2 east, PI/2 west, PI north. No more houses
// sprinkled on a ring: each plan follows its dwelling tradition —
// shore strip, ger ring, lane rows, south-facing compounds, alley
// blocks — around a shared well / market ground.
const S = 0, E = -Math.PI / 2, W = Math.PI / 2, N = Math.PI;
export const TOWN_PLANS = {
  // Brinehaven is a small thatched fishing village spread over a
  // big salt-coast region (zhi: 渔村五六个房子就行,盐海岸占地真
  // 加大,房屋不要跑水里): just six Jiaodong sea-grass stone
  // cottages scattered ~950 north-south by ~450 east-west, every
  // footprint well inland of coastX(y), round a market plaza and
  // well with the pier south-west and salt pans far south. No
  // house, yard or roof edge touches the water.
  brinehaven: [
    // north fishing cluster by the harbour road, south salt cluster
    // east of the pans (Gemini layout: north harbour, south salt)
    [20, -500, S + 0.08, 96, 62], [-50, -340, E - 0.06, 92, 60],
    [190, -230, W - 0.08, 94, 60], [320, 260, W + 0.06, 96, 62],
    [300, 410, W - 0.06, 94, 60], [280, 480, W + 0.08, 96, 62],
  ],
  // Mongolian ger camp: two rings round the central well and market,
  // every door due south whatever side of the ring the ger stands on.
  // Ring spread x1.28 with 70-wide gers (audit: 80-wide gers on an
  // 82 chord overlapped roofs and pen fences into each other).
  saltmere: [
    // three ger clusters (west / NE / south, NW road gap kept clear) round the central oboo,
    // every door facing south-east (yaw -PI/4)
    [-340, -20, -0.785, 70, 70], [-275, -95, -0.785, 70, 70],
    [-345, 95, -0.785, 70, 70], [-265, 55, -0.785, 70, 70],
    [-185, -35, -0.785, 70, 70],
    [300, -215, -0.785, 70, 70], [205, -240, -0.785, 70, 70],
    [295, -120, -0.785, 70, 70], [210, -125, -0.785, 70, 70],
    [-190, 190, -0.785, 70, 70], [-95, 255, -0.785, 70, 70],
    [10, 215, -0.785, 70, 70], [115, 260, -0.785, 70, 70],
    [205, 195, -0.785, 70, 70],
  ],
  // Mukeleng log houses: staggered rows either side of the forest
  // main street, fronts to the lane, one storehouse at the north end.
  pinehollow: [
    // street rows in two forest clusters split by a firebreak gap
    // (no houses dy -30..70, cross lane runs through it)
    [-175, -290, E, 94, 64], [-180, -200, E, 98, 66], [-175, -110, E, 94, 64],
    [-180, 110, E, 98, 66], [-175, 200, E, 94, 64], [-195, 285, E, 98, 66],
    [175, -245, W, 94, 64], [180, -155, W, 98, 66], [175, -65, W, 94, 64],
    [180, 135, W, 98, 66], [175, 225, W, 94, 64], [190, 305, W, 98, 66],
  ],
  // North-east courtyard compounds: main house on the north side,
  // wings east and west, gate in the south wall — every compound
  // sits north and faces south, in two clusters clear of the road.
  frostcamp: [
    // six south-facing rows of courtyard compounds, two per row,
    // plaza and tower kept clear on the east side
    [-270, -300, S, 122, 96], [-70, -300, S, 122, 96],
    [-270, -180, S, 126, 98], [-70, -180, S, 122, 96],
    [-270, -60, S, 122, 96], [-70, -60, S, 126, 98],
    [-270, 60, S, 126, 98], [-70, 60, S, 122, 96],
    [-270, 180, S, 122, 96], [-70, 180, S, 126, 98],
    [-270, 300, S, 122, 96], [-70, 300, S, 122, 96],
  ],
  dunecamp: [
    // compact ayiwang blocks: tight inner-court compounds on
    // narrow alleys round the bazaar, gates onto the alleys
    [-190, -205, S, 94, 82], [-95, -205, S, 96, 84], [95, -205, S, 96, 84],
    [190, -205, S, 94, 82], [-215, -70, E, 92, 82], [215, -70, W, 92, 82],
    [-215, 55, E, 92, 82], [215, 55, W, 92, 82],
    [-190, 180, N, 94, 82], [-95, 180, N, 96, 84],
    [95, 180, N, 96, 84], [190, 180, N, 94, 82],
  ],
};

// Town lanes: shore lane, ger spokes to the oboo, forest street
// with firebreak cross lane, compound rows, narrow alley grid.
export const TOWN_LANES = {
  brinehaven: [
    [[-190, -560], [-180, -300], [-165, -40], [-150, 300], [-135, 560]],
    [[120, -560], [115, -300], [110, 0], [120, 300], [140, 560]],
    [[-180, -300], [0, -290], [115, -300], [200, -295]],
    [[-165, -40], [0, -30], [110, 0], [220, 30]],
    [[-400, 300], [-150, 300], [120, 300], [240, 320]],
    [[-135, 560], [0, 570], [140, 560], [260, 520]],
  ],
  saltmere: [
    [[-240, -140], [0, -10]], [[250, -160], [0, -10]],
    [[0, 230], [0, -10]], [[-330, 15], [330, -10]],
  ],
  pinehollow: [
    [[-105, -340], [-108, 340]], [[105, -340], [108, 340]],
    [[-260, 20], [260, 20]], [[-180, -200], [180, -200]], [[-180, 200], [180, 200]],
  ],
  frostcamp: [
    [[-340, -240], [160, -240]], [[-340, 0], [160, 0]], [[-340, 240], [160, 240]],
    [[-170, -340], [-170, 340]], [[30, -340], [30, 340]],
  ],
  dunecamp: [
    [[-145, -260], [-145, 240]], [[0, -260], [0, 240]], [[145, -260], [145, 240]],
    [[-260, -140], [260, -140]], [[-260, -8], [260, -8]], [[-260, 118], [260, 118]],
  ],
};

// Shared town furniture: the well and market ground every settlement
// is planned around, plus each tradition's working clutter.
export const TOWN_PROPS = {
  brinehaven: [
    ['well', 55, 55, 0], ['stall', 105, 95, -0.4], ['stall', 140, 20, 0.3],
    ['stall', 10, 120, -0.2], ['cart', 35, 150, 0.7],
    ['rack', -175, -210, 0.2], ['rack', -160, 120, -0.15],
    ['rack', -170, 390, 0.1], ['crates', -130, -430, 0.4],
    ['crates', -115, 480, -0.3], ['stall', -20, -430, -0.2],
    ['crates', 240, 480, 0.5], ['cart', -35, -500, 1.2],
    ['rack', 210, -180, 0.3], ['crates', 260, 180, -0.4],
  ],
  saltmere: [
    ['oboo', 0, -10, 0], ['well', -55, 75, 0], ['stall', 65, 85, -0.5], ['stall', -80, 95, 0.4],
    ['hitch', -40, 105, 0], ['hitch', 50, 110, 0.2], ['cart', -110, -35, 1.1],
    ['pen', 135, 105, 0.3], ['crates', 95, -60, 0.6],
  ],
  pinehollow: [
    ['well', 58, -45, 0], ['stall', -62, 85, 0.15], ['stall', 62, 85, -0.15],
    ['woodpile', -105, -190, 0], ['woodpile', 105, 150, 0.4],
    ['cart', 0, 185, 0.1], ['crates', -60, -150, 0.5],
  ],
  frostcamp: [
    ['well', 95, 115, 0], ['stall', 175, 80, 0.5], ['stall', 65, 170, -0.3],
    ['sled', 150, -60, 0.8], ['woodpile', -170, -120, 0.2],
    ['ice', 220, -140, 0.4], ['cart', 120, 255, 1.2],
  ],
  dunecamp: [
    ['well', -45, 85, 0], ['stall', -100, 30, 0.2], ['stall', -30, 120, 0],
    ['stall', 45, 90, -0.2], ['cart', -145, -125, 0.9],
    ['jars', 150, -125, 0.3], ['crates', -60, -130, 0.7],
  ],
};

// Tower regions: each tower owns one named region of the chart
// (Brinewatch the Salt Coast, Pinewatch the Pine Forest, and so
// on). The chart itself is fully revealed from the start — no fog
// of war (zhi, 2026-12-26); regions name the survey progress.
export const TOWER_REGIONS = [
  { tower: 'brinewatch', name: 'THE SALT COAST', cx: 880, cy: 2250, rx: 980, ry: 1500 },
  { tower: 'pinewatch', name: 'PINE FOREST', cx: 1300, cy: 850, rx: 1180, ry: 1050 },
  { tower: 'saltspire', name: 'SALTMEADOW', cx: 2560, cy: 1650, rx: 1080, ry: 1080 },
  { tower: 'frostwatch', name: 'SNOWFIELDS', cx: 4500, cy: 650, rx: 1200, ry: 950 },
  { tower: 'dunewatch', name: 'THE DUNES', cx: 4500, cy: 2850, rx: 1200, ry: 950 },
];

// The five towers stand IN their towns now (zhi: 灯塔放在小镇里),
// each on the edge of its town plaza — Brinewatch north-west of
// Brinehaven's market ground, Pinewatch at the north end of Pine
// Hollow's main street, Saltspire on Saltmere's east plaza edge
// inside the ger ring, Frostwatch north-east of Frostcamp's plaza,
// Dunewatch on Dunecamp's north bazaar edge.
export const TOWERS = [
  { id: 'brinewatch', name: 'Brinewatch Tower', short: 'Brinewatch', x: 800, y: 2240, banner: '#ef6f53' },
  { id: 'pinewatch', name: 'Pinewatch Tower', short: 'Pinewatch', x: 1180, y: 720, banner: '#2e8b6e' },
  { id: 'saltspire', name: 'Saltspire Tower', short: 'Saltspire', x: 2710, y: 1840, banner: '#f2b33d' },
  { id: 'frostwatch', name: 'Frostwatch Tower', short: 'Frostwatch', x: 4600, y: 540, banner: '#5aa7d6' },
  { id: 'dunewatch', name: 'Dunewatch Tower', short: 'Dunewatch', x: 4480, y: 2840, banner: '#d97b2f' },
];

// Sixteen landmarks: the original eight pulled apart, eight more in
// the new wilderness between the towns so no long road is empty.
export const LANDMARKS = [
  { id: 'lighthouse', name: 'Salt Lighthouse', x: 660, y: 2220, kind: 'lighthouse' },
  { id: 'giantpine', name: 'The Giant Pine', x: 700, y: 620, kind: 'giantpine' },
  { id: 'windmill', name: 'Old Windmill', x: 2280, y: 1420, kind: 'windmill' },
  { id: 'whalebone', name: 'Whalebone Arch', x: 1160, y: 2900, kind: 'whalebone' },
  { id: 'mirrorlake', name: 'Mirror Lake', x: 3920, y: 2080, kind: 'lake' },
  { id: 'crystalcave', name: 'Crystal Cave', x: 3590, y: 1530, kind: 'cave' },
  { id: 'oasis', name: 'Oasis of Reeds', x: 4800, y: 2460, kind: 'oasis' },
  { id: 'crownpeak', name: 'Crown Peak', x: 4900, y: 340, kind: 'peak' },
  { id: 'harbourlight', name: 'Harbour Light', x: 820, y: 2920, kind: 'lighthouse' },
  { id: 'motherpine', name: 'The Mother Pine', x: 880, y: 1560, kind: 'giantpine' },
  { id: 'reedmill', name: 'Mill of Reeds', x: 3000, y: 2250, kind: 'windmill' },
  { id: 'reedpond', name: 'Reed Pond', x: 1750, y: 2620, kind: 'lake' },
  { id: 'frostcave', name: 'Frost Cave', x: 4350, y: 1380, kind: 'cave' },
  { id: 'duneoasis', name: 'Dune Oasis', x: 4720, y: 2060, kind: 'oasis' },
  { id: 'westpeak', name: 'West Peak', x: 1550, y: 420, kind: 'peak' },
  { id: 'crystalhollow', name: 'Crystal Hollow', x: 2650, y: 880, kind: 'cave' },
  { id: 'gullrock', name: 'Fairy Isle', x: 430, y: 620, kind: 'island' },
];

export const RIVER = [
  [3260, -120], [3140, 560], [3340, 1220], [3020, 1800],
  [3180, 2400], [2860, 3000], [2980, 3520],
];
// A second, western river: Pinewatch meltwater running south past
// Saltmere's west fields to Reed Pond. Roads bridge it where they cross.
export const RIVER2 = [
  [2150, -80], [2020, 520], [2180, 1080], [2060, 1560], [1900, 2050], [1820, 2380],
];
export const RIVERS = [RIVER, RIVER2];

export const ROADS = [
  // Brinehaven -> Saltmere (the coast road)
  [[960, 2360], [1440, 2170], [1980, 1970], [2560, 1840]],
  // Brinehaven -> Pine Hollow -> Pinewatch
  [[960, 2360], [1040, 1880], [1120, 1400], [1180, 980], [1180, 720]],
  // Saltmere -> Pinewatch (forest road)
  [[2560, 1840], [2180, 1530], [1750, 1150], [1180, 980], [1180, 720]],
  // Saltmere -> Saltspire
  [[2560, 1840], [2710, 1840]],
  // Saltmere -> Frostcamp -> Frostwatch (crosses the river on a bridge)
  [[2560, 1840], [3050, 1650], [3600, 1250], [4100, 1100], [4480, 1100], [4480, 720], [4600, 540]],
  // Saltmere -> Dunecamp -> Dunewatch (bridge, then the lake shore)
  [[2560, 1840], [3040, 2090], [3620, 2380], [4050, 2620], [4480, 2620], [4480, 2920]],
  // spur to the Mirror Lake dock
  [[3620, 2380], [3580, 2150]],
  // spur to Brinewatch
  [[960, 2360], [880, 2300], [800, 2240]],
  // south road: Brinehaven -> Reed Pond shore -> Dunecamp
  [[960, 2360], [1500, 2940], [2450, 3000], [3900, 2950], [4480, 2920]],
  // east road: Frostcamp -> Dune Oasis -> Dunecamp
  [[4480, 720], [4620, 1300], [4620, 1980], [4550, 2500], [4480, 2920]],
  // north road: Pine Hollow -> Frostcamp through the wilds
  [[1180, 720], [2050, 500], [3200, 620], [4100, 1100], [4480, 1100], [4480, 720]],
];

// Apply the west-sea expansion to every mainland placement above.
for (const t of TOWNS) t.x += MAINLAND_DX;
for (const t of TOWERS) t.x += MAINLAND_DX;
for (const r of TOWER_REGIONS) r.cx += MAINLAND_DX;
for (const lm of LANDMARKS) if (lm.id !== 'gullrock') lm.x += MAINLAND_DX;
for (const line of [...ROADS, ...RIVERS]) for (const pt of line) pt[0] += MAINLAND_DX;

// Offshore island district (zhi: 增加一个地图板块,海岛):
// Fairy Isle in the north-west sea plus two satellite islets.
// Beach rim, grass shoulder, pine core; a timber pier on its east
// shore and three sea-grass huts. Sailed to from Brinehaven harbour
// in the harbour skiff; the whole island is walkable ground.
export const ISLANDS = [
  // Fairy Isle enlarged (zhi: 岛太小了大一点): 720x1300, ~3x the
  // old island's area, room for a proper xianxia settlement.
  { id: 'gullrock', name: 'Fairy Isle', x: 430, y: 1050, rx: 360, ry: 650 },
  { id: 'gullrock-south', name: 'Little Fairy Isle', x: 280, y: 2020, rx: 135, ry: 205 },
  { id: 'gullrock-north', name: 'North Skerry', x: 255, y: 235, rx: 115, ry: 145 },
];
export const ISLAND = ISLANDS[0];
export const ISLAND_PIER = { x: 845, y: 1050 }; // east-shore landing
// Prescribed sea lane (zhi: 规定航线只能沿航线航行): the only legal
// ocean crossing, Brinehaven harbour -> Fairy Isle pier, buoyed in
// the world and dashed on the chart. Off-lane ocean is storm water
// no skiff may enter.
// Winding lane (zhi: 航线绕一点): S-bends west then north, so the
// crossing is a steered passage, not a straight dash.
export const SEA_ROUTE = [
  [1705, 2660], [1420, 2520], [1510, 2280], [1180, 2140], [1260, 1880],
  [980, 1720], [1080, 1460], [900, 1260], [845, 1050],
];
export const SEA_ROUTE_HALF = 115;
// Reefs in the lane (zhi: 路上加礁石障碍): jagged rocks offset
// alternately either side of the centreline, inside the buoyed
// corridor — the skiff must weave between them; the far side of
// the lane always stays open water.
export const REEFS = [
  { x: 1579, y: 2556, r: 42 }, { x: 1429, y: 2387, r: 46 },
  { x: 1360, y: 2175, r: 40 }, { x: 1184, y: 1999, r: 47 },
  { x: 1139, y: 1767, r: 42 }, { x: 994, y: 1576, r: 45 },
  { x: 1018, y: 1335, r: 40 }, { x: 835, y: 1165, r: 38 },
];
// Land road obstacles (zhi: 陆地路上也加障碍): fallen pines,
// boulder falls and broken carts sitting on one side of the road
// (offset 40 from the centreline, blocker r=24) — they narrow the
// corridor and must be steered round, never seal it.
export const ROAD_OBSTACLES = [
  { kind: 'log', x: 2439, y: 2293, yaw: -0.38 },
  { kind: 'rock', x: 2896, y: 2032, yaw: -0.35 },
  { kind: 'cart', x: 2165, y: 2089, yaw: -1.41 },
  { kind: 'log', x: 2319, y: 1647, yaw: -1.41 },
  { kind: 'rock', x: 3595, y: 1654, yaw: -2.46 },
  { kind: 'cart', x: 3117, y: 1351, yaw: -2.42 },
  { kind: 'log', x: 4015, y: 1698, yaw: -0.37 },
  { kind: 'rock', x: 4549, y: 1482, yaw: -0.63 },
  { kind: 'cart', x: 4006, y: 2013, yaw: 0.48 },
  { kind: 'log', x: 4548, y: 2199, yaw: 0.46 },
  { kind: 'rock', x: 2459, y: 2623, yaw: 0.82 },
  { kind: 'cart', x: 3220, y: 3013, yaw: 0.06 },
  { kind: 'log', x: 5711, y: 1019, yaw: 1.33 },
  { kind: 'rock', x: 2805, y: 571, yaw: -0.25 },
  { kind: 'cart', x: 3878, y: 606, yaw: 0.10 },
];
export function islandFactor(x, y, island = ISLAND) {
  const dx = (x - island.x) / island.rx, dy = (y - island.y) / island.ry;
  // Wobbled rim so the shore is a broken ellipse, not a stamp.
  const wobble = 1 + Math.sin(Math.atan2(dy, dx) * 5 + island.x) * 0.07
    + Math.sin(Math.atan2(dy, dx) * 9 + island.y) * 0.035;
  return Math.sqrt(dx * dx + dy * dy) / wobble;
}
export function nearestIslandFactor(x, y) {
  return Math.min(...ISLANDS.map((isle) => islandFactor(x, y, isle)));
}

export const LAKE = { x: 5120, y: 2080, rx: 610, ry: 390 };
export const LAKE2 = { x: 2950, y: 2620, rx: 330, ry: 200 };
export const LAKES = [LAKE, LAKE2];
export const DOCK = { x: 4790, y: 2080 };
export const STABLE = { x: 3950, y: 1990 };
export const START = { x: 3670, y: 1930 };
export const ELDER = { x: 3790, y: 1776, name: 'Elder Maren' };

export function coastX(y) {
  // Brinehaven reach (y 1600-3200) gets extra coves and headlands
  // so the salt coast shoreline runs long and broken, not a smooth
  // arc — the fishing village spreads along a real coast.
  const brineReach = Math.exp(-(((y - 2400) / 850) ** 2));
  return MAINLAND_DX + 610 + 150 * Math.sin(y * 0.0021 + 1.2) + 60 * Math.sin(y * 0.0055)
    + 70 * Math.sin((y - 1700) * 0.0075) * brineReach;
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

export function nearestPolylinePoint(px, py, line) {
  let best = null, bestD = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const x = ax + dx * t, y = ay + dy * t;
    const d = dist(px, py, x, y);
    if (d < bestD) { bestD = d; best = { x, y, d }; }
  }
  return best;
}
export function nearestRoadPoint(x, y) {
  let best = null;
  for (const road of ROADS) {
    const pt = nearestPolylinePoint(x, y, road);
    if (!best || pt.d < best.d) best = pt;
  }
  return best;
}
export function roadDistance(x, y) {
  let best = Infinity;
  for (const road of ROADS) best = Math.min(best, polylineDistance(x, y, road));
  return best;
}

export function riverDistance(x, y) {
  let best = Infinity;
  for (const river of RIVERS) best = Math.min(best, polylineDistance(x, y, river));
  return best;
}

export function lakeFactor(x, y, lake = LAKE) {
  const dx = (x - lake.x) / lake.rx, dy = (y - lake.y) / lake.ry;
  return Math.sqrt(dx * dx + dy * dy);
}
export function nearestLakeFactor(x, y) {
  return Math.min(...LAKES.map((lake) => lakeFactor(x, y, lake)));
}

// Town domains (zhi: 五镇都在各地形内,不要交界处): each town's
// whole built ground — houses, plaza, lanes, tower — sits inside
// ONE biome, never straddling a boundary. The score fields below
// put Brinehaven's cottages on grass, Saltmere mostly on grass and
// Frostcamp's centre on grass, so inside a town domain the town's
// own biome wins outright (water still wins over the domain: the
// sea, lakes and rivers stay water). Domain ellipse = the paved
// town apron, so map, minimap, ground paint, weather and speed all
// agree the town is wholly in its terrain.
export const TOWN_DOMAINS = {
  brinehaven: [480, 660], saltmere: [445, 415], pinehollow: [400, 370],
  frostcamp: [445, 415], dunecamp: [445, 415],
};
export function townDomainAt(x, y) {
  // Nearest domain wins where ellipses overlap (Brinehaven's long
  // salt-coast ellipse reaches Pine Hollow's south edge — that
  // ground is forest town, not beach).
  let best = null, bestD = 1;
  for (const town of TOWNS) {
    const [rx, ry] = TOWN_DOMAINS[town.id];
    const d = Math.hypot((x - town.x) / rx, (y - town.y) / ry);
    if (d < bestD) { bestD = d; best = town; }
  }
  return best;
}

export function biomeAt(x, y) {
  const isle = nearestIslandFactor(x, y);
  if (isle < 1) return isle > 0.80 ? 'beach' : 'grass';
  if (x < coastX(y)) return 'ocean';
  if (nearestLakeFactor(x, y) < 1) return 'lake';
  if (riverDistance(x, y) < 36) return 'river';
  const domain = townDomainAt(x, y);
  if (domain) return domain.biome;
  const n = valueNoise(x / 520, y / 520, 11) - 0.5;
  if (x < coastX(y) + 110) return 'beach';
  if (nearestLakeFactor(x, y) < 1.14 || riverDistance(x, y) < 56) return 'shore';
  const lx = x - MAINLAND_DX;
  const snowScore = (lx - 3600) / 1000 + (1320 - y) / 1000 + n * 0.9;
  if (snowScore > 0.30) return 'snow';
  const desertScore = (lx - 3400) / 1050 + (y - 2380) / 1000 + n * 0.9;
  if (desertScore > 0.66) return 'desert';
  const forestScore = (2200 - lx) / 1150 + (1560 - y) / 1150 + n * 1.1;
  if (forestScore > 0.72) return 'forest';
  if (valueNoise(x / 680, y / 680, 23) > 0.44) return 'meadow';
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
  if (dist(x, y, DOCK.x, DOCK.y) < 95) return true; // the dock pier
  if (x > 545 + MAINLAND_DX && x < 945 + MAINLAND_DX && Math.abs(y - 2660) < 27) return true; // Brinehaven harbour pier
  if (x > ISLAND_PIER.x - 130 && x < ISLAND_PIER.x + 95 && Math.abs(y - ISLAND_PIER.y) < 27) return true; // Fairy Isle pier
  const t = terrainAt(x, y);
  return !t.water || t.onBridge;
}

export function isSailable(x, y) {
  if (x < 24 || y < 24 || x > WORLD.w - 24 || y > WORLD.h - 24) return false;
  if (!terrainAt(x, y).water) return false;
  for (const reef of REEFS) if (dist(x, y, reef.x, reef.y) < reef.r) return false; // reef rock
  // Ocean only on the prescribed lane; lake and river stay free.
  if (biomeAt(x, y) === 'ocean') return seaRouteDistance(x, y) < SEA_ROUTE_HALF;
  return true;
}
export function seaRouteDistance(x, y) {
  return polylineDistance(x, y, SEA_ROUTE);
}

// Road-corridor rule (zhi): the surveyor travels the roads and cannot
// wander into the scenery. On foot or beast you may be on a road
// (road + shoulder), in a town plaza, at a tower, or at the dock /
// stable — everywhere else is look-only landscape (texture + culled
// props), never enterable ground.
export const CORRIDOR = { road: 72, town: 340, tower: 240, dock: 230, stable: 220 };
export function isOnRoute(x, y) {
  if (roadDistance(x, y) < CORRIDOR.road) return true;
  for (const town of TOWNS) {
    if (town.id === 'brinehaven') {
      if (Math.hypot((x - town.x) / 560, (y - town.y) / 840) < 1) return true;
    } else if (dist(x, y, town.x, town.y) < CORRIDOR.town) return true;
  }
  if (x > 545 + MAINLAND_DX && x < 945 + MAINLAND_DX && Math.abs(y - 2660) < 34) return true; // harbour pier
  if (nearestIslandFactor(x, y) < 1.02) return true; // island ground is open
  if (x > ISLAND_PIER.x - 140 && x < ISLAND_PIER.x + 105 && Math.abs(y - ISLAND_PIER.y) < 34) return true; // Fairy Isle pier
  for (const tower of TOWERS) if (dist(x, y, tower.x, tower.y) < CORRIDOR.tower) return true;
  if (dist(x, y, DOCK.x, DOCK.y) < CORRIDOR.dock) return true;
  if (dist(x, y, STABLE.x, STABLE.y) < CORRIDOR.stable) return true;
  return false;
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
// look = {skin, hair, hairStyle, hat, beard, glasses, prop, trim, build,
// job, silhouette} — GPT NPC pass: every one of the 22 reads by
// job silhouette + hat + oversized prop + main colour at a glance.
const NPC_DEFS = [
  ['Maren', 'saltmere', '#7a4a8c', 'The five towers, surveyor. Light them all and the continent is ours again.',
    { skin: '#c98a5e', hair: '#e8e2d4', hairStyle: 'bun', hat: 'hood', glasses: true, prop: 'staff', trim: '#c39bd3', build: 0.94, job: 'Elder', silhouette: 'robe' }],
  ['Bram', 'saltmere', '#b3542e', 'Bramble the land-beast is saddled by the stable. Roads are faster than fields.',
    { skin: '#eebd93', hair: '#4a2e1a', hairStyle: 'short', hat: 'flatcap', beard: '#4a2e1a', prop: 'hammer', trim: '#6d4a2a', apron: '#7a5230', build: 1.18, job: 'Stablemaster', silhouette: 'broad' }],
  ['Sella', 'brinehaven', '#1f7a8c', 'Brinewatch first, if you ask me. Mind the gulls on the coast road.',
    { skin: '#8a5a3b', hair: '#1c1c22', hairStyle: 'braid', hat: 'souwester', prop: 'rod', trim: '#f2b33d', build: 0.92, job: 'Fisher', silhouette: 'slim' }],
  ['Old Fen', 'brinehaven', '#33597e', 'A skiff waits at Mirror Lake dock. Sail it, do not walk the long shore.',
    { skin: '#f2c49b', hair: '#d8d8d8', hairStyle: 'bald', hat: 'sailor', beard: '#e8e8e8', prop: 'lantern', trim: '#d94f3d', build: 1.02, job: 'Sailor', silhouette: 'cloak' }],
  ['Ivo', 'pinehollow', '#274f37', 'Pinewatch beacon used to shine through the whole forest. Bring it back.',
    { skin: '#eebd93', hair: '#2c2c34', hairStyle: 'long', hat: 'hood', prop: 'bow', trim: '#8a6238', build: 0.96, job: 'Hunter', silhouette: 'cloak' }],
  ['Pell', 'pinehollow', '#8a6d2e', 'Salt crystals grow by the roadsides. Forty-eight of them, the old count says.',
    { skin: '#6b4226', hair: '#1c1c22', hairStyle: 'curly', hat: 'mushroom', prop: 'basket', trim: '#d94f3d', build: 0.88, job: 'Forager', silhouette: 'slim' }],
  ['Runa', 'frostcamp', '#4a7bab', 'Snow slows your boots. Ride, or take the Frostcamp road.',
    { skin: '#f7d7b8', hair: '#c96a35', hairStyle: 'braid', hat: 'furhood', prop: 'pick', trim: '#ffffff', build: 0.94, job: 'Ice guide', silhouette: 'parka' }],
  ['Kett', 'frostcamp', '#5d4a6b', 'Crown Peak watches Frostwatch. On a clear morning you can see both.',
    { skin: '#c98a5e', hair: '#2c2c34', hairStyle: 'mohawk', hat: 'headlamp', beard: '#2c2c34', prop: 'hammer', trim: '#f2b33d', apron: '#4a4a52', build: 1.22, job: 'Miner', silhouette: 'broad' }],
  ['Zara', 'dunecamp', '#c9452c', 'Dunes eat stamina. The Oasis of Reeds is worth the detour.',
    { skin: '#8a5a3b', hair: '#1c1c22', hairStyle: 'long', hat: 'scarf', prop: 'satchel', trim: '#1f9e8c', build: 0.95, job: 'Merchant', silhouette: 'wrap' }],
  ['Milo', 'dunecamp', '#d97b2f', 'Dunewatch last, at dusk. Trust me, surveyor.',
    { skin: '#eebd93', hair: '#6d4a2a', hairStyle: 'short', hat: 'straw', prop: 'scroll', trim: '#1f7a8c', build: 0.9, job: 'Guide', silhouette: 'slim' }],
  // Ten more townsfolk for the doubled continent (20 townsfolk; +2 Fairy Isle witnesses below).
  ['Tamsin', 'saltmere', '#c96a35', 'The south road runs past Reed Pond now. Long, but the lamps are lit.',
    { skin: '#f2c49b', hair: '#8a3b1e', hairStyle: 'braid', hat: 'straw', prop: 'flower', trim: '#f6d365', build: 0.93, job: 'Flower seller', silhouette: 'dress' }],
  ['Corin', 'saltmere', '#5d7a3a', 'Stay on the road, surveyor. The fields look soft and swallow boots.',
    { skin: '#8a5a3b', hair: '#1c1c22', hairStyle: 'short', hat: 'flatcap', prop: 'ledger', trim: '#dec084', build: 1.05, job: 'Road warden', silhouette: 'vest' }],
  ['Wren', 'brinehaven', '#e07856', 'Harbour Light still turns at night. Someone keeps it, nobody admits who.',
    { skin: '#f7d7b8', hair: '#c96a35', hairStyle: 'curly', hat: 'sailor', prop: 'bell', trim: '#1f7a8c', build: 0.89, job: 'Harbour keeper', silhouette: 'slim' }],
  ['Bodhi', 'brinehaven', '#1f9e8c', 'Salt on the road, salt in the soup. Brinehaven provides.',
    { skin: '#6b4226', hair: '#1c1c22', hairStyle: 'bald', hat: 'souwester', beard: '#2c2c34', prop: 'net', trim: '#f2b33d', build: 1.12, job: 'Salt fisher', silhouette: 'broad' }],
  ['Alder', 'pinehollow', '#356848', 'The Mother Pine is older than the towers. Bow when you pass.',
    { skin: '#c98a5e', hair: '#e8e2d4', hairStyle: 'long', hat: 'hood', beard: '#e8e2d4', prop: 'axe', trim: '#8a6238', build: 1.0, job: 'Forester', silhouette: 'cloak' }],
  ['Fenn', 'pinehollow', '#7050b5', 'Saltspire stands on our plaza edge in Saltmere. Z and X to look around.',
    { skin: '#eebd93', hair: '#4a2e1a', hairStyle: 'short', hat: 'mushroom', prop: 'rope', trim: '#d94f3d', build: 0.91, job: 'Scout', silhouette: 'slim' }],
  ['Signe', 'frostcamp', '#5aa7d6', 'Frost Cave sings when the wind is east. Pretty. Do not go in alone.',
    { skin: '#f7d7b8', hair: '#d8d8d8', hairStyle: 'braid', hat: 'furhood', prop: 'crystal', trim: '#d94f3d', build: 0.95, job: 'Crystal keeper', silhouette: 'parka' }],
  ['Osk', 'frostcamp', '#48566b', 'East road to the dunes is the long way round. Worth it for the oasis.',
    { skin: '#eebd93', hair: '#795638', hairStyle: 'short', hat: 'headlamp', beard: '#795638', prop: 'shovel', trim: '#a6a8a7', apron: '#5d4a3a', build: 1.2, job: 'Road mender', silhouette: 'broad' }],
  ['Layla', 'dunecamp', '#b64f82', 'Dune Oasis palms mean water. The road knows the way, follow it.',
    { skin: '#9c6848', hair: '#34251f', hairStyle: 'long', hat: 'scarf', prop: 'scales', trim: '#e6c58a', build: 0.94, job: 'Trader', silhouette: 'wrap' }],
  ['Idris', 'dunecamp', '#343b64', 'Stars over Dunewatch, every clear night. The tower counts them back.',
    { skin: '#754d37', hair: '#b8b7b0', hairStyle: 'braid', hat: 'straw', prop: 'telescope', trim: '#c6d3d8', build: 0.9, job: 'Star watcher', silhouette: 'robe' }],
];

export function buildWorld(seed = 20261224) {
  const rng = makeRng(seed);
  const world = {
    trees: [], rocks: [], houses: [], decor: [], crystals: [],
    npcs: [], animals: [], mountains: [], lamps: [], signs: [], townProps: [],
    bridges: findBridges(), blockers: [],
  };
  const clearOfRoad = (x, y, pad) => roadDistance(x, y) > pad;
  const clearOfPlaces = (x, y, pad) =>
    TOWNS.every((t) => dist(x, y, t.x, t.y) > pad) &&
    TOWERS.every((t) => dist(x, y, t.x, t.y) > pad * 0.7);

  // Mountains: a snow range in the north-east, hills elsewhere.
  const peaks = [
    [4760, 300, 150], [5040, 520, 130], [4300, 240, 115], [4940, 860, 120],
    [3950, 420, 95], [5120, 1120, 110], [4120, 340, 85], [4850, 1250, 90],
    [2160, 360, 80], [2840, 480, 75], [1240, 300, 70],
    [3300, 300, 85], [1750, 240, 78], [900, 480, 72], [3700, 420, 88],
    [4900, 1500, 96], [600, 900, 76], [3100, 3200, 82],
  ];
  for (const [x, y, s] of peaks) {
    world.mountains.push({ x: x + MAINLAND_DX, y, s, snow: x > 3800 });
    world.blockers.push({ x: x + MAINLAND_DX, y: y + s * 0.18, r: s * 0.52 });
  }

  // Houses follow each town's hand-planned settlement layout
  // (TOWN_PLANS): shore strip, ger ring, lane rows, south-facing
  // compounds, alley blocks — fronts, footprints and blockers all
  // come from the plan, so the aerial read is deliberate.
  for (const town of TOWNS) {
    for (const [dx, dy, yaw, w, h] of TOWN_PLANS[town.id]) {
      const x = town.x + dx, y = town.y + dy;
      const house = {
        x, y, w, h, yaw,
        roof: town.roofs[Math.floor(rng() * town.roofs.length)],
        wall: town.walls[Math.floor(rng() * town.walls.length)],
        style: town.id,
        chimney: rng() > 0.35, seed: rng(),
      };
      world.houses.push(house);
      world.blockers.push({ x, y: y + 6, r: Math.min(w, h) * 0.52 });
    }
    for (const [kind, dx, dy, yaw] of TOWN_PROPS[town.id]) {
      const prop = { kind, x: town.x + dx, y: town.y + dy, yaw, town: town.id, seed: rng() };
      world.townProps.push(prop);
      if (kind === 'well' || kind === 'stall' || kind === 'cart') {
        world.blockers.push({ x: prop.x, y: prop.y, r: kind === 'well' ? 22 : 26 });
      }
    }
    world.lamps.push({ x: town.x - 52, y: town.y - 30 }, { x: town.x + 52, y: town.y + 34 });
  }

  // Fairy Isle settlement: six ancient halls round a drying
  // rack, palms on the beach rim, pines in the core. Hand-placed
  // so the island reads as a lived-in outpost, not empty scenery.
  for (const [hx, hy, yaw] of [
    [330, 860, 0.3], [540, 1010, -1.2], [300, 1180, 0.15],
    [520, 1300, -0.4], [360, 1440, 0.9], [560, 760, -0.2],
  ]) {
    const house = {
      x: hx, y: hy, w: 92, h: 60, yaw,
      roof: '#6B6B3F', wall: '#9A8F7D', style: 'fairyisle',
      chimney: true, seed: rng(),
    };
    world.houses.push(house);
    world.blockers.push({ x: hx, y: hy + 6, r: 31 });
  }
  world.townProps.push(
    { kind: 'rack', x: 640, y: 940, yaw: 0.4, town: 'gullrock', seed: rng() },
    { kind: 'crates', x: 665, y: 1110, yaw: -0.3, town: 'gullrock', seed: rng() },
    { kind: 'well', x: 450, y: 1120, yaw: 0, town: 'gullrock', seed: rng() },
  );
  world.blockers.push({ x: 450, y: 1120, r: 22 });
  world.blockers.push({ x: 430, y: 620, r: 52 }); // pagoda base
  for (const o of ROAD_OBSTACLES) world.blockers.push({ x: o.x, y: o.y, r: 24 });
  for (const [tx, ty, kind] of [
    [170, 760, 'palm'], [660, 820, 'palm'], [150, 1280, 'palm'], [640, 1420, 'palm'],
    [260, 560, 'palm'], [430, 1560, 'palm'], [430, 960, 'darkpine'], [240, 1040, 'darkpine'],
    [600, 1180, 'darkpine'], [280, 2020, 'palm'], [255, 235, 'darkpine'],
    [200, 920, 'palm'], [680, 1080, 'palm'], [330, 1330, 'darkpine'],
  ]) {
    world.trees.push({ x: tx, y: ty, kind, s: 0.85 + rng() * 0.3, seed: rng(), snow: false });
    world.blockers.push({ x: tx, y: ty + 4, r: 11 });
  }
  world.lamps.push({ x: 770, y: 1005 }, { x: 770, y: 1095 });

  // Road lamps every ~650px along every road: the corridor reads as a
  // lit route through look-only scenery, day and night.
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, ay] = road[i], [bx, by] = road[i + 1];
      const len = dist(ax, ay, bx, by);
      const steps = Math.floor(len / 650);
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        const side = (s + i) % 2 ? 1 : -1;
        const dx = (bx - ax) / len, dy = (by - ay) / len;
        world.lamps.push({
          x: ax + (bx - ax) * t - dy * side * 52,
          y: ay + (by - ay) * t + dx * side * 52,
        });
      }
    }
  }

  // No lamp post inside a house footprint or standing in water
  // (audit: a Brinehaven town lamp sat inside a cottage).
  world.lamps = world.lamps.filter((l) =>
    !WATER_BIOMES.has(biomeAt(l.x, l.y))
    && world.houses.every((h) => dist(l.x, l.y, h.x, h.y) > 78));

  // Vegetation is biome-locked so a screenshot names its region:
  // dark tall pines in the forest, snow-loaded blue pines, blossom
  // trees over the meadow, palms only on the salt coast, cacti in
  // the dunes (palms survive at the oasis landmark only).
  for (let i = 0; i < 19000 && world.trees.length < 2000; i++) {
    const x = 60 + rng() * (WORLD.w - 120);
    const y = 60 + rng() * (WORLD.h - 120);
    let biome = biomeAt(x, y);
    if (WATER_BIOMES.has(biome) || !clearOfRoad(x, y, 82) || !clearOfPlaces(x, y, 150)) continue;
    if (world.mountains.some((m) => dist(x, y, m.x, m.y) < m.s * 2.35)) continue; // no trees embedded in a peak slope
    if (world.houses.some((h) => dist(x, y, h.x, h.y) < 112)) continue; // never inside a roof
    // Settlement ground stays open: no trees inside the ger ring,
    // courtyard compounds or ayiwang alleys, and the forest main
    // street and shore lane stay clear so the layout reads.
    let inTown = false;
    for (const town of TOWNS) {
      const dx = x - town.x, dy = y - town.y;
      if (town.id === 'saltmere' && Math.hypot(dx, dy) < 405) inTown = true;
      if ((town.id === 'frostcamp' || town.id === 'dunecamp')
        && Math.hypot(dx, dy) < 325) inTown = true;
      if (town.id === 'pinehollow' && Math.abs(dx) < 118 && Math.abs(dy) < 335) inTown = true;
      if (town.id === 'brinehaven' && Math.hypot(dx / 620, dy / 920) < 1) inTown = true;
    }
    if (inTown) continue;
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

  for (let i = 0; i < 2600 && world.rocks.length < 460; i++) {
    const x = 60 + rng() * (WORLD.w - 120), y = 60 + rng() * (WORLD.h - 120);
    const biome = biomeAt(x, y);
    if (WATER_BIOMES.has(biome) || !clearOfRoad(x, y, 68)) continue;
    if (world.mountains.some((m) => dist(x, y, m.x, m.y) < m.s * 2.35)) continue;
    if (TOWNS.some((t) => t.id === 'brinehaven'
      ? Math.hypot((x - t.x - 60) / 520, (y - t.y) / 720) < 1.05
      : dist(x, y, t.x, t.y) < 455)) continue; // no boulders on paved town ground
    if (world.houses.some((h) => dist(x, y, h.x, h.y) < 74)) continue;
    const rock = { x, y, s: 0.6 + rng() * 1.1, seed: rng(), snow: biome === 'snow' };
    world.rocks.push(rock);
    if (rock.s > 0.95) world.blockers.push({ x, y, r: 15 * rock.s });
  }

  // Ground decor, biome-locked and dense enough to read at zoom:
  // shells/starfish, flower drifts, mushrooms/ferns, ice shards,
  // bones/tumbleweed. Extra rings around each town so the plaza
  // edge already announces the region.
  for (let i = 0; i < 11800; i++) {
    const x = 40 + rng() * (WORLD.w - 80), y = 40 + rng() * (WORLD.h - 80);
    const biome = biomeAt(x, y);
    if (WATER_BIOMES.has(biome)) continue;
    world.decor.push({ x, y, biome, seed: rng() });
  }
  for (const town of TOWNS) {
    for (let i = 0; i < 140; i++) {
      const ang = rng() * Math.PI * 2, rad = 120 + rng() * 260;
      const x = town.x + Math.cos(ang) * rad, y = town.y + Math.sin(ang) * rad * 0.8;
      if (!isWalkable(x, y)) continue;
      world.decor.push({ x, y, biome: town.biome, seed: rng() });
    }
  }

  // Salt crystals grow at the roadside (inside the corridor's edge),
  // sampled along the roads themselves so every one is reachable
  // without leaving the road.
  for (let i = 0; i < 20000 && world.crystals.length < CRYSTAL_TOTAL; i++) {
    const road = ROADS[Math.floor(rng() * ROADS.length)];
    const seg = Math.floor(rng() * (road.length - 1));
    const [ax, ay] = road[seg], [bx, by] = road[seg + 1];
    const len = dist(ax, ay, bx, by) || 1;
    const t = rng();
    const side = rng() > 0.5 ? 1 : -1;
    const off = (42 + rng() * 24) * side;
    const x = ax + (bx - ax) * t - ((by - ay) / len) * off;
    const y = ay + (by - ay) * t + ((bx - ax) / len) * off;
    if (!isWalkable(x, y) || WATER_BIOMES.has(biomeAt(x, y))) continue; // never in lake/river beside a bridge
    if (world.houses.some((h) => dist(x, y, h.x, h.y) < 92)) continue;
    if (world.crystals.some((c) => dist(x, y, c.x, c.y) < 228)) continue; // towers in towns shortened the roads
    world.crystals.push({ id: world.crystals.length, x, y, taken: false, seed: rng() });
  }

  for (const [name, townId, color, line, look] of NPC_DEFS) {
    const town = TOWNS.find((t) => t.id === townId);
    world.npcs.push({
      name, color, line, look, town: town.name, homeX: town.x, homeY: town.y,
      x: town.x + (rng() - 0.5) * 150, y: town.y + (rng() - 0.5) * 110,
      tx: 0, ty: 0, wait: rng() * 3, facing: 1, phase: rng() * 9, elder: name === 'Maren',
    });
  }
  const elder = world.npcs[0];
  elder.x = ELDER.x; elder.y = ELDER.y; elder.homeX = ELDER.x; elder.homeY = ELDER.y;

  // Fairy Isle witnesses (zhi: 仙岛加NPC): the pagoda keeper south
  // of the sixth tower and the old keeper's heir by the ancient
  // halls. Small wander radius so they stay at their posts and
  // never drift into the pagoda blocker or off the finale path.
  for (const def of [
    { name: 'Keeper Lian', x: 590, y: 928, color: '#1f5f5b',
      line: 'No boat has crossed the reefs in my lifetime, surveyor.',
      look: { skin: '#c98a5e', hair: '#e8e2d4', hairStyle: 'bun', hat: 'topknot', beard: '#e8e2d4', glasses: true, prop: 'lantern', trim: '#f2b33d', build: 0.94, job: 'Pagoda keeper', silhouette: 'robe' } },
    { name: 'Shen', x: 502, y: 884, color: '#b23a2e',
      line: 'My grandmother copied the register, then burned her copy.',
      look: { skin: '#f2c49b', hair: '#1c1c22', hairStyle: 'bun', hat: 'topknot', prop: 'scroll', trim: '#f6ead2', build: 0.9, job: "Keeper's heir", silhouette: 'robe' } },
  ]) {
    world.npcs.push({
      name: def.name, color: def.color, line: def.line, look: def.look,
      town: 'Fairy Isle', homeX: def.x, homeY: def.y,
      x: def.x, y: def.y, tx: def.x, ty: def.y,
      wait: rng() * 3, facing: -1, phase: rng() * 9, elder: false,
      wanderRadius: 30,
    });
  }

  const animalKinds = [
    ['deer', 1040, 1040], ['deer', 1900, 860], ['deer', 1400, 1800],
    ['goat', 4180, 760], ['goat', 4420, 1000], ['sheep', 2300, 2160],
    ['sheep', 2800, 1520], ['gull', 840, 2120], ['gull', 1040, 2560], ['fox', 3360, 1640],
    ['deer', 900, 1700], ['deer', 2300, 900], ['goat', 4600, 1500],
    ['sheep', 1900, 2400], ['sheep', 3200, 2600], ['gull', 760, 2800],
    ['gull', 3800, 1900], ['fox', 1580, 1260], ['fox', 4300, 2400], ['deer', 2900, 2100],
  ];
  for (const [kind, x, y] of animalKinds) {
    world.animals.push({ kind, x: x + MAINLAND_DX, y, homeX: x + MAINLAND_DX, homeY: y, tx: x + MAINLAND_DX, ty: y, wait: rng() * 2, facing: 1, phase: rng() * 9 });
  }

  // Fairy Isle finale path: keep the pier -> pagoda climb clear of
  // random trees/rocks (hand-placed island trees stay).
  const finalePath = [[845, 1050], [620, 900], [430, 700]];
  const clearedTrees = world.trees.filter((t) => polylineDistance(t.x, t.y, finalePath) < 82);
  world.trees = world.trees.filter((t) => !clearedTrees.includes(t));
  world.rocks = world.rocks.filter((r) => polylineDistance(r.x, r.y, finalePath) >= 82);
  world.blockers = world.blockers.filter((b) =>
    !clearedTrees.some((t) => Math.abs(b.x - t.x) < 1 && Math.abs(b.y - (t.y + 4)) < 1));

  world.signs = [
    { x: 2430, y: 1750, text: 'Saltmere crossroads — every road starts here. Stay on them.' },
    { x: 1120, y: 2240, text: 'Coast road north to Pine Hollow, east to Saltmere.' },
    { x: 3040, y: 1680, text: 'River bridge. Frostcamp and Frostwatch beyond.' },
    { x: 3170, y: 2210, text: 'Mirror Lake dock south-east. The skiff is free to surveyors.' },
    { x: 1385, y: 1210, text: 'Pinewatch Tower stands in Pine Hollow. Mind the roots.' },
    { x: 2050, y: 2935, text: 'South road: Reed Pond west, Dunecamp east. Lamps mark the way.' },
    { x: 4420, y: 1760, text: 'East road: Dune Oasis south, Frostcamp north.' },
    { x: 2200, y: 700, text: 'North road: Pine Hollow west, Frostcamp east. Saltspire stands in Saltmere.' },
    { x: 720, y: 990, text: 'Fairy Isle (仙岛). Harbour skiff sails the buoyed lane from Brinehaven pier — off-lane sea is storm water.' },
  ];
  for (const s of world.signs) if (!s.text.startsWith('Fairy Isle')) s.x += MAINLAND_DX;

  // Keep the stable, dock and start clear of scenery blockers so
  // mounting / boarding / spawning can never wedge on a tree.
  world.trees = world.trees.filter((t) =>
    dist(t.x, t.y, STABLE.x, STABLE.y) > 80 && dist(t.x, t.y, DOCK.x, DOCK.y) > 80
    && dist(t.x, t.y, START.x, START.y) > 80);
  world.blockers = world.blockers.filter((b) =>
    dist(b.x, b.y, STABLE.x, STABLE.y) > 95 && dist(b.x, b.y, DOCK.x, DOCK.y) > 95
    && dist(b.x, b.y, START.x, START.y) > 95);

  for (const tower of TOWERS) world.blockers.push({ x: tower.x, y: tower.y + 8, r: 36 });
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lighthouse' || lm.kind === 'windmill' || lm.kind === 'cave' || lm.kind === 'giantpine') {
      world.blockers.push({ x: lm.x, y: lm.y + 8, r: 30 });
    }
  }
  return world;
}
