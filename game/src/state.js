// One game state, advanced by one update function. The browser loop,
// the screenshot scenarios and the headless completion test all drive
// the game through here, so they can never drift apart.
import { buildWorld, START, WORLD, biomeAt } from './world-gen.js';
import { createPlayer, updatePlayer } from './player.js';
import { createVehicles } from './vehicle.js';
import { createQuestState, checkDiscoveries } from './quests.js';
import { TUNING, CAMERA, VIEW_W, VIEW_H } from './config.js';
import { clamp, lerp, makeRng } from './random.js';
import { BANNER_LINES } from './story.js';
import { createTitleState, updateTitle, cameraSpeed } from './title.js';

export function createGameState(seed = 20261224) {
  return {
    seed,
    world: buildWorld(seed),
    player: createPlayer(START.x, START.y),
    vehicles: createVehicles(),
    quest: createQuestState(),
    camera: { x: START.x, y: START.y, zoom: CAMERA.zoom, angle: 0 },
    time: 0,
    dayT: 0.34,              // 0 dawn, 0.5 noon, 1 dusk, wraps through night
    screen: 'title',         // title | play | ending
    title: createTitleState(),
    mapOpen: false,
    bursts: [],
    events: [],
    weather: makeWeather(seed),
    clouds: makeClouds(seed),
    rng: makeRng(seed ^ 0x9e3779b9),
  };
}

function makeWeather(seed) {
  const rng = makeRng(seed ^ 0x51ab);
  const drops = [];
  for (let i = 0; i < 130; i++) drops.push({ x: rng(), y: rng(), s: 0.5 + rng(), drift: rng() * 6.28 });
  return { drops, kind: 'petals' };
}

function makeClouds(seed) {
  const rng = makeRng(seed ^ 0x77cd);
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    clouds.push({ x: rng() * 5600 - 200, y: rng() * 3600 - 100, s: 0.7 + rng() * 1.3, speed: 6 + rng() * 9 });
  }
  return clouds;
}

function wander(state, actor, dt, radius, speed) {
  actor.wait -= dt;
  const dx = actor.tx - actor.x, dy = actor.ty - actor.y;
  const d = Math.hypot(dx, dy);
  if (d < 8 || actor.wait < -6) {
    if (actor.wait <= 0) {
      actor.tx = actor.homeX + (state.rng() - 0.5) * radius * 2;
      actor.ty = actor.homeY + (state.rng() - 0.5) * radius * 1.4;
      actor.wait = 1.5 + state.rng() * 3.5;
    }
    actor.moving = false;
    return;
  }
  if (actor.wait > 0 && d < 60) { actor.moving = false; return; }
  actor.x += (dx / d) * speed * dt;
  actor.y += (dy / d) * speed * dt;
  actor.facing = dx > 0 ? 1 : -1;
  actor.phase += dt * 8;
  actor.moving = true;
}

export function updateGame(state, input, dt) {
  state.time += dt;
  state.dayT = (state.dayT + dt / TUNING.dayLengthSeconds) % 1;

  // Start screen: opening cinematic orbits the five towers; the
  // surveyor and gameplay wait behind the menu.
  if (state.screen === 'title') {
    updateTitle(state, dt);
    for (const cloud of state.clouds) {
      cloud.x += cloud.speed * dt;
      if (cloud.x > WORLD.w + 300) cloud.x = -300;
    }
    state.bursts = state.bursts.filter((b) => (b.t += dt) < 1.6);
    state.player.moving = false;
    return;
  }

  if (state.screen === 'play' && !state.mapOpen && !state.quest.dialogue) {
    updatePlayer(state, input, dt);
    checkDiscoveries(state);
  } else {
    state.player.moving = false;
  }

  // Off-screen is scenery, not simulation (zhi): townsfolk and animals
  // only wander near the surveyor; far away they are texture, not entities.
  for (const npc of state.world.npcs) {
    if (!npc.elder && Math.hypot(npc.x - state.player.x, npc.y - state.player.y) < 1100) {
      wander(state, npc, dt, npc.wanderRadius ?? 95, 52);
    }
  }
  for (const animal of state.world.animals) {
    if (Math.hypot(animal.x - state.player.x, animal.y - state.player.y) < 1100) {
      wander(state, animal, dt, animal.kind === 'gull' ? 170 : 120, animal.kind === 'gull' ? 95 : 46);
    }
  }
  for (const cloud of state.clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x > WORLD.w + 300) cloud.x = -300;
  }
  state.bursts = state.bursts.filter((b) => (b.t += dt) < 1.6);

  const biome = biomeAt(state.player.x, state.player.y);
  // Storm front: 18s every 95s — land rainstorm ashore, ocean
  // storm at sea (zhi: 陆地暴风雨,海洋风暴). Same clock, worse water.
  const squallNow = (state.time % 95) > 77;
  const atSea = biome === 'ocean' || (state.player.mode === 'boat' && biome === 'lake');
  state.weather.storm = squallNow ? (atSea ? 'sea' : 'land') : null;
  if (squallNow && !state.weather.squall && state.screen === 'play') {
    state.quest.banner = atSea
      ? { kicker: 'WEATHER RULE', title: 'OCEAN STORM 海洋风暴', sub: BANNER_LINES.seaStorm, until: state.time + 3 }
      : { kicker: 'WEATHER RULE', title: 'LAND RAINSTORM 陆地暴风雨', sub: BANNER_LINES.landStorm, until: state.time + 3 };
  }
  state.weather.squall = squallNow;
  // Ambient particles name the biome: salt spray on the coast,
  // spores in the pine dark, petals over the meadow, snow, sand.
  state.weather.kind = squallNow ? (state.weather.storm === 'sea' ? 'storm' : 'rain') : biome === 'snow' ? 'snow'
    : biome === 'forest' ? 'spores'
    : biome === 'meadow' ? 'petals'
    : biome === 'desert' ? 'sand'
    : biome === 'beach' || biome === 'shore' || biome === 'ocean' ? 'salt' : 'motes';

  // Camera leads the surveyor a little so the road ahead is framed.
  // Z/X (or ,/. and mouse-drag) rotates the view to look left/right;
  // movement keys stay screen-relative (see player.js).
  const p = state.player;
  // True-3D third-person camera: yaw is where the camera looks,
  // angle (= yaw + PI/2) keeps movement keys screen-relative.
  // Z/X turns the view left/right; otherwise the camera eases
  // behind the direction of travel.
  if (state.camera.yaw == null) state.camera.yaw = (state.camera.angle || 0) - Math.PI / 2;
  // Anything that sets angle directly (tests, shot scenarios) wins.
  if (Math.abs((state.camera.angle || 0) - (state.camera.yaw + Math.PI / 2)) > 0.001) {
    state.camera.yaw = (state.camera.angle || 0) - Math.PI / 2;
    state.camera.hold = 2.2;
  }
  if (input.rotate) {
    state.camera.yaw += input.rotate * CAMERA.rotateSpeed * cameraSpeed(state) * dt;
    state.camera.hold = 2.2;
  } else if (p.moving && !(state.camera.hold > 0)) {
    const heading = Math.atan2(p.vy, p.vx);
    let d = (heading - state.camera.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    state.camera.yaw += d * (1 - Math.exp(-1.6 * dt));
  }
  if (state.camera.hold > 0) state.camera.hold -= dt;
  state.camera.angle = state.camera.yaw + Math.PI / 2;
  const leadX = clamp(p.vx * 0.32, -130, 130);
  const leadY = clamp(p.vy * 0.32, -90, 90);
  const blend = 1 - Math.exp(-4.2 * dt);
  state.camera.x = lerp(state.camera.x, p.x + leadX, blend);
  state.camera.y = lerp(state.camera.y, p.y + leadY, blend);
  const halfW = VIEW_W / state.camera.zoom / 2;
  const halfH = VIEW_H / state.camera.zoom / 2;
  const cos = Math.abs(Math.cos(state.camera.angle || 0));
  const sin = Math.abs(Math.sin(state.camera.angle || 0));
  const extX = cos * halfW + sin * halfH;
  const extY = sin * halfW + cos * halfH;
  state.camera.x = clamp(state.camera.x, extX - 220, WORLD.w - extX + 220);
  state.camera.y = clamp(state.camera.y, extY - 180, WORLD.h - extY + 180);
}

export function daylight(dayT) {
  // Returns 0 at night, 1 at noon, smooth through dawn and dusk.
  const sun = Math.sin(dayT * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5;
  return clamp(sun * 1.25, 0.12, 1);
}

export function resetGame(state) {
  const fresh = createGameState(state.seed);
  fresh.screen = 'play';
  return fresh;
}
