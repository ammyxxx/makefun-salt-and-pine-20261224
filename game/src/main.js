// Salt & Pine index: quest chain in quests.js (stage + litTowers 0/5,
// 20 NPC dialogues, Q route choice, T beam fast-travel 30 stamina,
// crystal upgrade every 6), travel modes in player.js/vehicle.js
// (foot/Bramble/skiff, squall slows all every 95s), continent data in
// world-gen.js (5 Chinese-vernacular towns, 5 towers, 17 landmarks,
// 48 crystals, 59 houses, 2000 trees, 5200x3400, 11 roads, road-
// corridor movement, back-view camera), 3D renderer render-world.js,
// HUD/map in render-hud.js/minimap.js. No save, no network, static.
// Browser boot: canvas sizing, the game loop, event sounds, and the
// ?shot= scenarios used for screenshots. All gameplay lives elsewhere.
import { VIEW_W, VIEW_H } from './config.js';
import { createGameState, updateGame, resetGame } from './state.js';
import { renderScene } from './render-world.js';
import { createInput, attachInput } from './input.js';
import { performInteraction } from './player.js';
import { fastTravel, chooseDialogue, moveDialogueChoice, startOpeningDialogue } from './quests.js';
import { createAudio } from './audio.js';
import { applyShotScenario } from './shots.js';
import {
  moveTitleMenu, confirmTitleMenu, closeTitleSettings, menuItems,
  moveCharacterCursor, chooseCharacter,
} from './title.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 20261224;
let state = createGameState(seed);
const shot = params.get('shot');
if (shot) applyShotScenario(state, shot);

const input = createInput();
const audio = createAudio();
let chirpTimer = 4;

function enterPlay() {
  state.screen = 'play';
  state.title.started = true;
  state.title.settingsOpen = false;
  state.camera.focusX = null;
  state.camera.focusY = null;
  state.camera.pitchDeg = undefined;
  state.camera.frameX = undefined;
  state.camera.frameY = undefined;
  state.camera.zoom = 1.65;
  state.camera.yaw = -Math.PI / 2;
  state.camera.angle = 0;
  state.camera.x = state.player.x;
  state.camera.y = state.player.y;
  if (state.title.sound) audio.ensureStarted();
  audio.setEnabled(state.title.sound);
}
function titleAction(action) {
  if (action === 'start') {
    // First Start Game: opening visual-novel scene — townsfolk tell
    // the Salt Isle story line by line (skippable), then play.
    // After an Esc pause, Start Game simply resumes the survey.
    const firstStart = !state.title.started;
    enterPlay();
    if (firstStart) startOpeningDialogue(state);
  } else if (action === 'settings-change') {
    audio.setEnabled(state.title.sound);
    if (state.title.sound) audio.ensureStarted();
  }
}
const hitRect = (rects, x, y) => (rects || []).findIndex(
  (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);

attachInput(canvas, state, input, {
  onFirstGesture: () => { if (state.title.sound) audio.ensureStarted(); },
  onTitleMove: (dir) => moveTitleMenu(state, dir),
  onTitleCharacterMove: (dx, dy) => moveCharacterCursor(state, dx, dy),
  onTitleConfirm: () => titleAction(confirmTitleMenu(state)),
  onTitleClick: (x, y) => {
    if (state.title.characterOpen) {
      const hit = hitRect(state.title.characterRects, x, y);
      if (hit >= 0) chooseCharacter(state, hit);
      return;
    }
    if (state.title.settingsOpen) {
      const hit = hitRect(state.title.settingsRects, x, y);
      if (hit >= 0) { state.title.settingsIndex = hit; titleAction(confirmTitleMenu(state)); }
      return;
    }
    const hit = hitRect(state.title.menuRects, x, y);
    if (hit >= 0 && menuItems(state)[hit].enabled) {
      state.title.menuIndex = hit;
      titleAction(confirmTitleMenu(state));
    }
  },
  onTitleHover: (x, y) => {
    if (state.title.characterOpen) {
      const hit = hitRect(state.title.characterRects, x, y);
      if (hit >= 0) state.title.characterCursor = hit;
      return;
    }
    if (state.title.settingsOpen) {
      const hit = hitRect(state.title.settingsRects, x, y);
      if (hit >= 0) state.title.settingsIndex = hit;
      return;
    }
    const hit = hitRect(state.title.menuRects, x, y);
    if (hit >= 0 && menuItems(state)[hit].enabled) state.title.menuIndex = hit;
  },
  onEnter: () => {
    if (state.title.sound) audio.ensureStarted();
    if (state.screen === 'ending') state.screen = 'play';
  },
  onInteract: () => {
    if (state.title.sound) audio.ensureStarted();
    if (state.screen === 'play' && !state.mapOpen) performInteraction(state);
  },
  onDialogueChoice: (idx) => {
    if (state.screen === 'play' && !state.mapOpen) chooseDialogue(state, idx);
  },
  onDialogueMove: (dir) => {
    if (state.screen === 'play' && !state.mapOpen) moveDialogueChoice(state, dir);
  },
  onBeamTravel: () => {
    if (state.screen === 'play' && !state.mapOpen) fastTravel(state);
  },
  onRouteChoice: () => {
    if (state.screen === 'play' && !state.mapOpen) {
      state.quest.showRouteChoice = !state.quest.showRouteChoice;
    }
  },
  onToggleMap: () => {
    if (state.screen === 'play') state.mapOpen = !state.mapOpen;
  },
  onEscape: () => {
    if (state.screen === 'title') { closeTitleSettings(state); return; }
    if (state.mapOpen) { state.mapOpen = false; return; }
    if (state.quest.dialogue && state.quest.dialogue.kind === 'opening') {
      state.quest.dialogue = null; // Esc skips the intro
      return;
    }
    if (state.screen === 'play' && !state.quest.dialogue) {
      // Pause back to the start menu; Start Game resumes this survey.
      state.screen = 'title';
      state.title.menuIndex = 0;
      state.title.settingsOpen = false;
    }
  },
  onRestart: () => {
    if (state.screen === 'ending' || state.screen === 'play') {
      const keep = { ...state.title, started: true };
      Object.assign(state, resetGame(state));
      state.title = keep;
      window.__saltAndPine = state;
    }
  },
});
window.__saltAndPine = state;

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (!shot) updateGame(state, input, dt);
  else state.time += dt * 0.25;
  for (const event of state.events.splice(0)) audio.playEvent(event);
  chirpTimer -= dt;
  if (chirpTimer <= 0) { chirpTimer = 5 + Math.random() * 7; audio.chirp(); }
  renderScene(ctx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
