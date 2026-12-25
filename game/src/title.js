// Conventional start screen (zhi): Start / Continue / Settings menu
// over an opening cinematic — the camera orbits the five survey
// towers in turn while the townsfolk carousel introduces the NPCs.
// English introduction; only the title itself keeps 盐屿.
import { TOWERS } from './world-gen.js';
import { clamp, lerp } from './random.js';

export const TOUR_SECONDS = 7;      // per tower, incl. the glide to the next
export const NPC_SECONDS = 4;       // per townsfolk card
export const SPEED_OPTIONS = [
  { label: 'Slow', value: 0.7 },
  { label: 'Normal', value: 1 },
  { label: 'Fast', value: 1.5 },
];

export function createTitleState() {
  return {
    menuIndex: 0,          // 0 start · 1 continue · 2 settings
    settingsOpen: false,
    settingsIndex: 0,      // 0 sound · 1 camera speed · 2 back
    sound: true,
    speedIndex: 1,
    started: false,        // Continue unlocks once a survey is running
    orbitT: 0,
    menuRects: [],
    settingsRects: [],
  };
}

export function cameraSpeed(state) {
  return SPEED_OPTIONS[state.title.speedIndex].value;
}

// Which tower the opening tour is circling right now.
export function tourTower(state) {
  const t = state.title.orbitT;
  const index = Math.floor(t / TOUR_SECONDS) % TOWERS.length;
  return { tower: TOWERS[index], index, local: t % TOUR_SECONDS };
}

export function carouselNpc(state) {
  const t = state.title.orbitT;
  const index = Math.floor(t / NPC_SECONDS) % state.world.npcs.length;
  return { npc: state.world.npcs[index], index, phase: (t % NPC_SECONDS) / NPC_SECONDS };
}

const smooth = (t) => t * t * (3 - 2 * t);

// Advance the opening cinematic: orbit each tower, glide to the next
// in the last 1.8s, and let the light roll dusk -> night -> dawn
// across the full tour so the backdrop never sits still.
export function updateTitle(state, dt) {
  const title = state.title;
  title.orbitT += dt;
  const { tower, index, local } = tourTower(state);
  const next = TOWERS[(index + 1) % TOWERS.length];
  let focusX = tower.x, focusY = tower.y;
  if (local > TOUR_SECONDS - 1.8) {
    const k = smooth(clamp((local - (TOUR_SECONDS - 1.8)) / 1.8, 0, 1));
    focusX = lerp(tower.x, next.x, k);
    focusY = lerp(tower.y, next.y, k);
  }
  const yaw = -2.2 + title.orbitT * 0.30;
  state.camera.focusX = focusX;
  state.camera.focusY = focusY;
  state.camera.distM = 26 + Math.sin(title.orbitT * 0.22) * 2.4;
  state.camera.pitchDeg = 24;
  // Frame the tower right of the menu panel, not behind it.
  state.camera.frameX = 905;
  state.camera.frameY = 425; // tower clear of the carousel card
  state.camera.yaw = yaw;
  state.camera.angle = yaw + Math.PI / 2;
  state.camera.x = focusX;
  state.camera.y = focusY;
  state.dayT = (0.60 + title.orbitT / 180) % 1;
  state.weather.kind = 'motes';
}

export function menuItems(state) {
  return [
    { id: 'start', label: state.title.started ? 'New Survey' : 'Start Survey', enabled: true },
    { id: 'continue', label: 'Continue', enabled: state.title.started },
    { id: 'settings', label: 'Settings', enabled: true },
  ];
}

export function settingsItems(state) {
  return [
    { id: 'sound', label: 'Sound', value: state.title.sound ? 'On' : 'Off' },
    { id: 'speed', label: 'Camera speed', value: SPEED_OPTIONS[state.title.speedIndex].label },
    { id: 'back', label: 'Back', value: '' },
  ];
}

export function moveTitleMenu(state, dir) {
  const title = state.title;
  if (title.settingsOpen) {
    title.settingsIndex = (title.settingsIndex + dir + 3) % 3;
    return;
  }
  const items = menuItems(state);
  let i = title.menuIndex;
  for (let step = 0; step < 3; step++) {
    i = (i + dir + 3) % 3;
    if (items[i].enabled) break;
  }
  title.menuIndex = i;
}

// Confirm the highlighted entry. Returns the action for main.js to
// carry out ('start' | 'continue' | 'settings-change' | null);
// opening/closing settings is handled here.
export function confirmTitleMenu(state) {
  const title = state.title;
  if (title.settingsOpen) {
    const item = settingsItems(state)[title.settingsIndex];
    if (item.id === 'sound') { title.sound = !title.sound; return 'settings-change'; }
    if (item.id === 'speed') {
      title.speedIndex = (title.speedIndex + 1) % SPEED_OPTIONS.length;
      return 'settings-change';
    }
    title.settingsOpen = false;
    return null;
  }
  const item = menuItems(state)[title.menuIndex];
  if (!item.enabled) return null;
  if (item.id === 'settings') { title.settingsOpen = true; title.settingsIndex = 0; return null; }
  return item.id;
}

export function closeTitleSettings(state) {
  if (!state.title.settingsOpen) return false;
  state.title.settingsOpen = false;
  return true;
}
