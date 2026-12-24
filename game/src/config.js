// SALT & PINE — shared constants: canvas size, palette, tuning knobs.
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TILE = 40;

export const PALETTE = {
  ink: '#17323b',
  panel: 'rgba(18, 42, 50, 0.88)',
  panelEdge: '#e8b34b',
  parchment: '#f6ead2',
  parchmentDim: '#e5d3ab',
  amber: '#f2b33d',
  coral: '#ef6f53',
  teal: '#1f7a72',
  cream: '#fff7e6',
  muted: '#b9cdc9',
};

export const FONT_TITLE = "Georgia, 'DejaVu Serif', serif";
export const FONT_BODY = "Verdana, 'DejaVu Sans', sans-serif";

export const TUNING = {
  walkSpeed: 215,
  sprintSpeed: 330,
  beastSpeed: 445,
  boatSpeed: 375,
  staminaDrain: 26,
  staminaRegen: 20,
  interactRadius: 92,
  discoverRadius: 190,
  dayLengthSeconds: 420,
};

export const MODE_LABELS = {
  foot: 'ON FOOT',
  beast: 'RIDING BRAMBLE',
  boat: 'SAILING THE SKIFF',
};
