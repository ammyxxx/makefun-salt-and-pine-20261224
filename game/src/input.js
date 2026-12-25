// Keyboard and mouse: WASD/arrows to move, Shift to sprint, E to
// interact, M for the parchment map, click-to-travel, wheel to zoom.
import { VIEW_W, VIEW_H } from './config.js';
import { clamp } from './random.js';

export function createInput() {
  return { x: 0, y: 0, sprint: false, keys: new Set() };
}

export function attachInput(canvas, state, input, hooks) {
  const recompute = () => {
    const k = input.keys;
    input.x = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    input.y = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    input.sprint = k.has('shift');
  };

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    input.keys.add(key);
    recompute();
    if (key === 'enter') hooks.onEnter();
    else if (key === 'e' || key === ' ') hooks.onInteract();
    else if (key === 'm') hooks.onToggleMap();
    else if (key === 't') hooks.onBeamTravel();
    else if (key === 'q') hooks.onRouteChoice();
    else if (key === 'escape') hooks.onEscape();
    else if (key === 'r') hooks.onRestart();
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.key.toLowerCase());
    recompute();
  });
  window.addEventListener('blur', () => { input.keys.clear(); recompute(); });

  canvas.addEventListener('pointerdown', (event) => {
    hooks.onFirstGesture();
    if (state.screen === 'title') { hooks.onEnter(); return; }
    if (state.mapOpen || state.screen === 'ending') return;
    const rect = canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) / rect.width * VIEW_W;
    const sy = (event.clientY - rect.top) / rect.height * VIEW_H;
    const wx = state.camera.x + (sx - VIEW_W / 2) / state.camera.zoom;
    const wy = state.camera.y + (sy - VIEW_H / 2) / state.camera.zoom;
    state.player.moveTarget = { x: clamp(wx, 30, 2570), y: clamp(wy, 30, 1670) };
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    state.camera.zoom = clamp(state.camera.zoom * (event.deltaY < 0 ? 1.09 : 0.92), 0.62, 1.25);
  }, { passive: false });
}
