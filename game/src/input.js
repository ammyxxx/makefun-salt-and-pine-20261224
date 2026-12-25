// Keyboard and mouse: WASD/arrows to move (screen-relative), Shift to
// sprint, E to interact, M for the parchment map, T beam travel,
// Q route panel, Z/X or ,/. to rotate the camera and look left/right,
// mouse-drag to rotate, click to travel, wheel to zoom.
import { VIEW_W, VIEW_H, CAMERA } from './config.js';
import { WORLD } from './world-gen.js';
import { clamp } from './random.js';

export function createInput() {
  return { x: 0, y: 0, sprint: false, rotate: 0, keys: new Set() };
}

export function attachInput(canvas, state, input, hooks) {
  const recompute = () => {
    const k = input.keys;
    input.x = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    input.y = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    input.sprint = k.has('shift');
    input.rotate = (k.has('x') || k.has('.') ? 1 : 0) - (k.has('z') || k.has(',') ? 1 : 0);
  };

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    input.keys.add(key);
    recompute();
    // Start screen menu owns the keyboard: navigate + confirm.
    if (state.screen === 'title') {
      if (state.title && state.title.characterOpen
        && (key === 'arrowleft' || key === 'a')) hooks.onTitleCharacterMove(-1, 0);
      else if (state.title && state.title.characterOpen
        && (key === 'arrowright' || key === 'd')) hooks.onTitleCharacterMove(1, 0);
      else if (key === 'arrowup' || key === 'w') hooks.onTitleMove(-1);
      else if (key === 'arrowdown' || key === 's') hooks.onTitleMove(1);
      else if (key === 'enter' || key === 'e' || key === ' ') hooks.onTitleConfirm();
      else if (key === 'escape') hooks.onEscape();
      return;
    }
    if (key === 'enter') hooks.onEnter();
    else if (key === 'e' || key === ' ') hooks.onInteract();
    else if (['1', '2', '3'].includes(key) && hooks.onDialogueChoice) hooks.onDialogueChoice(Number(key) - 1);
    else if ((key === 'arrowup' || key === 'arrowdown') && hooks.onDialogueMove) {
      hooks.onDialogueMove(key === 'arrowdown' ? 1 : -1);
    }
    else if (key === 'm') hooks.onToggleMap();
    else if (key === 't') hooks.onBeamTravel();
    else if (key === 'q') hooks.onRouteChoice();
    else if (key === 'c') state.camera.angle = 0; // C recentres the view north-up
    else if (key === 'escape') hooks.onEscape();
    else if (key === 'r') hooks.onRestart();
  });
  window.addEventListener('keyup', (event) => {
    input.keys.delete(event.key.toLowerCase());
    recompute();
  });
  window.addEventListener('blur', () => { input.keys.clear(); recompute(); });

  // Drag rotates the camera (look left/right along the road); a plain
  // click without drag still sets a travel target, un-rotated into
  // world space so the surveyor walks where you clicked.
  let drag = null;
  const canvasPoint = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * VIEW_W,
      y: (event.clientY - rect.top) / rect.height * VIEW_H,
    };
  };
  canvas.addEventListener('pointerdown', (event) => {
    hooks.onFirstGesture();
    if (state.screen === 'title') {
      const pt = canvasPoint(event);
      hooks.onTitleClick(pt.x, pt.y);
      return;
    }
    drag = { x: event.clientX, y: event.clientY, moved: 0 };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (state.screen === 'title') {
      const pt = canvasPoint(event);
      hooks.onTitleHover(pt.x, pt.y);
      return;
    }
    if (!drag || state.mapOpen || state.screen === 'ending') return;
    const dx = event.clientX - drag.x;
    drag.moved += Math.abs(dx);
    if (drag.moved > 6) {
      state.camera.angle = (state.camera.angle || 0) - dx * 0.005;
      drag.x = event.clientX;
      drag.y = event.clientY;
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    const wasDrag = drag && drag.moved > 6;
    drag = null;
    if (wasDrag || state.mapOpen || state.screen === 'ending' || state.screen === 'title') return;
    const rect = canvas.getBoundingClientRect();
    const sx = (event.clientX - rect.left) / rect.width * VIEW_W;
    const sy = (event.clientY - rect.top) / rect.height * VIEW_H;
    // Visual-novel dialogue: click a choice button, or click anywhere
    // else to confirm the highlighted choice (never click-to-travel).
    if (state.quest.dialogue) {
      const rects = state.quest.dialogue.choiceRects || [];
      const hit = rects.findIndex((r) => sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h);
      if (hit >= 0 && hooks.onDialogueChoice) hooks.onDialogueChoice(hit);
      else hooks.onInteract();
      return;
    }
    const lx = (sx - VIEW_W / 2) / state.camera.zoom;
    const ly = (sy - VIEW_H / 2) / state.camera.zoom;
    const a = state.camera.angle || 0;
    const wx = state.camera.x + lx * Math.cos(a) - ly * Math.sin(a);
    const wy = state.camera.y + lx * Math.sin(a) + ly * Math.cos(a);
    state.player.moveTarget = { x: clamp(wx, 30, WORLD.w - 30), y: clamp(wy, 30, WORLD.h - 30) };
  });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (state.screen === 'title') return;
    state.camera.zoom = clamp(
      state.camera.zoom * (event.deltaY < 0 ? 1.09 : 0.92),
      CAMERA.minZoom, CAMERA.maxZoom,
    );
  }, { passive: false });
}
