// Conventional start screen (zhi): centred title, one-line
// tagline, and just three big buttons — Start Game / Character /
// Settings — over an opening cinematic that orbits the five
// survey towers while the townsfolk carousel runs bottom-right.
// Character page: six protagonist designs, selectable, applied
// to the surveyor in the world and in dialogue portraits.
import { TOWERS } from './world-gen.js';
import { clamp, lerp } from './random.js';

export const TOUR_SECONDS = 7;      // per tower, incl. the glide to the next
export const NPC_SECONDS = 4;       // per townsfolk card
export const SPEED_OPTIONS = [
  { label: 'Slow', value: 0.7 },
  { label: 'Normal', value: 1 },
  { label: 'Fast', value: 1.5 },
];

// Six protagonist designs (GPT hero sheet): silhouette, palette
// and prop differ per option; the choice drives the 3D surveyor
// and the visual-novel portrait.
export const CHARACTERS = [
  { id: 'saltwind', name: 'Saltwind Returner', zh: '盐风归人', desc: 'Short hair, salt shovel, brass gear',
    coat: '#71858A', trim: '#B38C50', hair: '#292F32', skin: '#E8B48C', hat: 'none', hairStyle: 'bob', prop: 'shovel' },
  { id: 'bellmaker', name: 'Bellmaker', zh: '钟匠', desc: 'High ponytail, vest, pocket watch',
    coat: '#574435', trim: '#D3A34F', hair: '#171D1B', skin: '#E8B48C', hat: 'none', hairStyle: 'ponytail', prop: 'watch' },
  { id: 'mender', name: 'Coast Mender', zh: '海岸修补匠', desc: 'Red knit cap, sea-blue jacket, wrench',
    coat: '#65858A', trim: '#B75F48', hair: '#292522', skin: '#D99E73', hat: 'knit', hairStyle: 'curly', prop: 'wrench' },
  { id: 'traveller', name: 'Homebound Traveller', zh: '归乡旅人', desc: 'Bob hair, brown coat, satchel',
    coat: '#6E5542', trim: '#B18B4C', hair: '#29221F', skin: '#E8B48C', hat: 'none', hairStyle: 'bob', prop: 'satchel' },
  { id: 'towerguest', name: 'Tower Guest', zh: '钟楼归客', desc: 'Side braid, pine coat, bell key',
    coat: '#344C3D', trim: '#AD8951', hair: '#211E20', skin: '#F0C8A0', hat: 'none', hairStyle: 'braid', prop: 'key' },
  { id: 'saltgirl', name: 'Saltfield Girl', zh: '盐田野丫头', desc: 'Topknot, green overalls, red wristband',
    coat: '#466044', trim: '#B45D48', hair: '#29231F', skin: '#D99E73', hat: 'none', hairStyle: 'bun', prop: 'hammer' },
];

export function selectedCharacter(state) {
  return CHARACTERS[state.title.characterIndex] || CHARACTERS[0];
}

export function createTitleState() {
  return {
    menuIndex: 0,          // 0 start · 1 character · 2 settings
    settingsOpen: false,
    characterOpen: false,
    characterIndex: 0,     // chosen protagonist (CHARACTERS)
    characterCursor: 0,    // highlight on the character page
    characterRects: [],
    settingsIndex: 0,      // 0 sound · 1 camera speed · 2 back
    sound: true,
    speedIndex: 1,
    started: false,        // Start Game resumes once a survey is running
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
  // Frame the tower right of the centred menu, not behind it.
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
  void state;
  return [
    { id: 'start', label: 'Start Game', enabled: true },
    { id: 'character', label: 'Character', enabled: true },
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
  if (title.characterOpen) { moveCharacterCursor(state, 0, dir); return; }
  if (title.settingsOpen) {
    title.settingsIndex = (title.settingsIndex + dir + 3) % 3;
    return;
  }
  const items = menuItems(state);
  let i = title.menuIndex;
  for (let step = 0; step < items.length; step++) {
    i = (i + dir + items.length) % items.length;
    if (items[i].enabled) break;
  }
  title.menuIndex = i;
}

// Character page is a 3x2 grid; arrows/WASD move the highlight,
// Enter chooses, Esc cancels back to the previous design.
export function moveCharacterCursor(state, dx, dy) {
  const title = state.title;
  const col = (title.characterCursor % 3 + dx + 3) % 3;
  const row = (Math.floor(title.characterCursor / 3) + dy + 2) % 2;
  title.characterCursor = row * 3 + col;
}

export function chooseCharacter(state, index) {
  state.title.characterIndex = index;
  state.title.characterCursor = index;
  state.title.characterOpen = false;
}

// Confirm the highlighted entry. Returns the action for main.js to
// carry out ('start' | 'settings-change' | 'character-change' | null);
// opening/closing settings is handled here.
export function confirmTitleMenu(state) {
  const title = state.title;
  if (title.characterOpen) { chooseCharacter(state, title.characterCursor); return 'character-change'; }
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
  if (item.id === 'character') {
    title.characterOpen = true;
    title.characterCursor = title.characterIndex;
    return null;
  }
  return item.id;
}

export function closeTitleSettings(state) {
  if (state.title.characterOpen) {
    state.title.characterOpen = false;
    state.title.characterCursor = state.title.characterIndex;
    return true;
  }
  if (!state.title.settingsOpen) return false;
  state.title.settingsOpen = false;
  return true;
}
