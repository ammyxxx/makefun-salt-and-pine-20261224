// SALT & PINE — shared constants: canvas size, palette, tuning knobs.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TILE = 40;

// Gemini image-review pass: deep-teal panels with a double gold
// edge (outer rule + inner hairline) over a rice-paper chart. The
// six-colour family stays; the teal deepens so the gold reads as
// inlay rather than outline, and the paper warms toward rice.
export const PALETTE = {
  ink: '#07302C',          // deep teal (darkest)
  pine: '#0E4A44',         // teal (panel light)
  panel: 'rgba(7, 48, 44, 0.94)',
  panelEdge: '#D9B45C',    // salt-crystal gold, outer rule
  panelKeyline: 'rgba(217, 180, 92, 0.42)', // inner hairline
  parchment: '#F6EFD8',    // rice paper
  parchmentDim: '#D8C9A3', // aged rice paper
  amber: '#D9B45C',
  coral: '#D9B45C',        // warnings stay in the six-colour family
  teal: '#0E4A44',
  tide: '#6FB7A5',         // tide teal (secondary accent)
  deepSea: '#07302C',
  pineForest: '#0E4A44',
  sandRock: '#D8C9A3',
  cream: '#F6EFD8',
  muted: '#D8C9A3',
};

// Five lighting sets (GPT final): dawn / morning / noon / dusk /
// night, interpolated around the day cycle (dayT 0 dawn, 0.5 noon).
export const LIGHTING = [
  { name: 'dawn', at: 0.0, skyTop: '#5A6FA8', skyMid: '#F2A65A', skyLow: '#F7C873', fog: [238, 183, 140], ambient: 0.48 },
  { name: 'morning', at: 0.25, skyTop: '#6FA8CF', skyMid: '#BFDCE8', skyLow: '#EAF2EE', fog: [196, 214, 222], ambient: 0.62 },
  { name: 'noon', at: 0.5, skyTop: '#4E94C8', skyMid: '#A8D2E8', skyLow: '#EAF6F2', fog: [190, 220, 230], ambient: 0.72 },
  { name: 'dusk', at: 0.75, skyTop: '#3E4A7A', skyMid: '#E07856', skyLow: '#F2B33D', fog: [232, 160, 120], ambient: 0.46 },
  { name: 'night', at: 0.92, skyTop: '#0E1630', skyMid: '#1C2A4A', skyLow: '#24344E', fog: [38, 48, 78], ambient: 0.30 },
];

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mixRgb(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
function rgbCss(rgb) { return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`; }

export function lightingAt(dayT) {
  const t = ((dayT % 1) + 1) % 1;
  let a = LIGHTING[LIGHTING.length - 1], b = LIGHTING[0];
  for (let i = 0; i < LIGHTING.length; i++) {
    const cur = LIGHTING[i], nxt = LIGHTING[(i + 1) % LIGHTING.length];
    const end = nxt.at > cur.at ? nxt.at : nxt.at + 1;
    const tt = t < cur.at ? t + 1 : t;
    if (tt >= cur.at && tt <= end) { a = cur; b = nxt; break; }
  }
  const span = (b.at > a.at ? b.at : b.at + 1) - a.at;
  const tt = t < a.at ? t + 1 : t;
  const k = span ? Math.min(1, Math.max(0, (tt - a.at) / span)) : 0;
  return {
    name: k < 0.5 ? a.name : b.name,
    skyTop: rgbCss(mixRgb(hexRgb(a.skyTop), hexRgb(b.skyTop), k)),
    skyMid: rgbCss(mixRgb(hexRgb(a.skyMid), hexRgb(b.skyMid), k)),
    skyLow: rgbCss(mixRgb(hexRgb(a.skyLow), hexRgb(b.skyLow), k)),
    fog: mixRgb(a.fog, b.fog, k),
    ambient: a.ambient + (b.ambient - a.ambient) * k,
  };
}

// Adaptive fog tiers (Gemini image review): one fixed exponential
// curve made noon look hazy and night look clear. Fog now steps by
// conditions — clear / golden / night / squall — interpolated so
// tier changes never pop. start = clear-air metres before fog
// bites, density = exponential falloff length, max = ceiling.
export const FOG_TIERS = {
  clear: { start: 900, density: 2600, max: 0.78 },
  golden: { start: 620, density: 2050, max: 0.86 },
  night: { start: 430, density: 1550, max: 0.90 },
  squall: { start: 260, density: 1050, max: 0.94 },
};

export function fogProfileAt(dayT, squall01 = 0) {
  const t = ((dayT % 1) + 1) % 1;
  // Daylight strength peaks at noon (0.5), troughs at night (0.92+).
  const day = Math.max(0, Math.min(1, 1 - Math.abs(t - 0.5) / 0.42));
  const golden = Math.max(0, 1 - Math.abs(day - 0.38) / 0.38);
  const night = Math.max(0, 1 - day / 0.30);
  const mix = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
  const tier = (from, to, k) => ({
    start: mix(from.start, to.start, k),
    density: mix(from.density, to.density, k),
    max: mix(from.max, to.max, k),
  });
  let profile = tier(FOG_TIERS.clear, FOG_TIERS.golden, golden);
  profile = tier(profile, FOG_TIERS.night, night);
  profile = tier(profile, FOG_TIERS.squall, squall01);
  profile.name = squall01 > 0.45 ? 'squall'
    : night > 0.55 ? 'night' : golden > 0.55 ? 'golden' : 'clear';
  return profile;
}

export const FONT_TITLE = "Georgia, 'DejaVu Serif', serif";
export const FONT_BODY = "system-ui, 'Segoe UI', 'DejaVu Sans', sans-serif";

export const TUNING = {
  walkSpeed: 215,
  sprintSpeed: 330,
  beastSpeed: 445,
  boatSpeed: 375,
  staminaDrain: 26,
  staminaRegen: 20,
  interactRadius: 92,
  discoverRadius: 300,
  dayLengthSeconds: 420,
};

// Horizon pass (GPT five-round verdict A+C+F): three parallax far
// layers + seeded landmark chain + pseudo-height shading. Pure
// presentation — independent switches, zero collision/gameplay impact.
export const HORIZON = {
  enabled: true,
  parallax: [0.08, 0.17, 0.28], // fog ridge / landmark chain / far treeline
  foreground: true, // corner framing, kept under ~8% of the frame
  pseudoHeight: true, // bright tops, dark sides, contact shadows
};

// Close camera (zhi): default zoom frames the road and the scenery
// on both sides only (~776px of world across), wheel zooms 1.0-2.6,
// Z/X or mouse-drag rotates the view to look left and right.
export const CAMERA = { zoom: 1.65, minZoom: 1.0, maxZoom: 2.6, rotateSpeed: 1.7 };

export const MODE_LABELS = {
  foot: 'ON FOOT',
  beast: 'RIDING BRAMBLE',
  boat: 'SAILING THE SKIFF',
};
