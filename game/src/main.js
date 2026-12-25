// Salt & Pine index: quest chain in quests.js (stage + litTowers 0/5),
// travel modes in player.js/vehicle.js (foot/Bramble/skiff), continent
// data in world-gen.js (5 towns/towers, 16 landmarks, 48 crystals,
// 5200x3400 continent, road-corridor movement, rotating close camera),
// HUD/map in render-hud.js/minimap.js. No save, no network, static files.
// Browser boot: canvas sizing, the game loop, event sounds, and the
// ?shot= scenarios used for screenshots. All gameplay lives elsewhere.
import { VIEW_W, VIEW_H } from './config.js';
import { createGameState, updateGame, resetGame } from './state.js';
import { renderScene } from './render-world.js';
import { createInput, attachInput } from './input.js';
import { performInteraction } from './player.js';
import { fastTravel, chooseDialogue, moveDialogueChoice } from './quests.js';
import { createAudio } from './audio.js';
import { applyShotScenario } from './shots.js';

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

attachInput(canvas, state, input, {
  onFirstGesture: () => audio.ensureStarted(),
  onEnter: () => {
    audio.ensureStarted();
    if (state.screen === 'title') state.screen = 'play';
    else if (state.screen === 'ending') state.screen = 'play';
  },
  onInteract: () => {
    audio.ensureStarted();
    if (state.screen === 'title') { state.screen = 'play'; return; }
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
  onEscape: () => { state.mapOpen = false; },
  onRestart: () => {
    if (state.screen === 'ending' || state.screen === 'play') {
      Object.assign(state, resetGame(state));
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
