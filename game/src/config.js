// SALT & PINE — shared constants: canvas size, palette, tuning knobs.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TILE = 40;

// GPT five-round art direction: one deep-pine HUD family over a
// deep-sea / pine-forest / sand-rock world palette, salt-white text,
// amber reserved for objectives and lit things.
export const PALETTE = {
  ink: '#172C2B',
  panel: 'rgba(23, 44, 43, 0.92)',
  panelEdge: '#D1A45F',
  parchment: '#F1EBDD',
  parchmentDim: '#D8CDB2',
  amber: '#D1A45F',
  coral: '#E07856',
  teal: '#18352F',
  deepSea: '#233F4B',
  pineForest: '#18352F',
  sandRock: '#B6A98B',
  cream: '#F1EBDD',
  muted: '#B9C4B8',
};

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
