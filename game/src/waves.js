// Gerstner wave field + boat buoyancy (zhi: GPT 海浪物理简化版).
// Four directional Gerstner components: each surface point orbits
// horizontally as well as rising, which sharpens crests and flattens
// troughs the way real wind waves do. Frequencies follow deep-water
// dispersion, omega = sqrt(g * k), with g scaled to world units
// (24 units = 1 m), so long swells travel faster than chop.
// The same analytic field drives the water mesh, the whitecap arcs,
// the lane buoys and the boat: buoyancy samples the wave height at
// bow / stern / port / starboard and turns the height differences
// into heave, pitch and roll, so the skiff rides the actual sea
// surface instead of bobbing on an unrelated sine.
const G = 9.81 * 24; // gravity in world units / s^2

// dir: travel direction (rad), len: wavelength, amp: amplitude,
// q: Gerstner steepness (horizontal orbit, 0..1).
const COMPONENTS = [
  { dir: -0.35, len: 460, amp: 3.1, q: 0.55 }, // main swell, from the west sea
  { dir: 0.55, len: 265, amp: 1.9, q: 0.5 },
  { dir: -1.15, len: 150, amp: 1.05, q: 0.45 },
  { dir: 1.9, len: 88, amp: 0.5, q: 0.4 }, // surface chop
].map((c) => {
  const k = (Math.PI * 2) / c.len;
  return { ...c, k, omega: Math.sqrt(G * k), dx: Math.cos(c.dir), dy: Math.sin(c.dir) };
});

// Ocean storm steepens and grows the whole field; calm lake/river
// water only ever sees the damped version (callers pass scale).
export function waveScale(storm) {
  return storm === 'sea' ? 2.3 : 1;
}

// Full Gerstner displacement at a surface point: [dx, dy, height].
export function waveDisplacement(x, y, t, scale = 1) {
  let dx = 0, dy = 0, h = 0;
  for (const c of COMPONENTS) {
    const phase = c.k * (c.dx * x + c.dy * y) - c.omega * t;
    const a = c.amp * scale;
    h += a * Math.sin(phase);
    const orbit = c.q * a * Math.cos(phase);
    dx += c.dx * orbit;
    dy += c.dy * orbit;
  }
  return [dx, dy, h];
}

export function waveHeightAt(x, y, t, scale = 1) {
  let h = 0;
  for (const c of COMPONENTS) {
    h += c.amp * scale * Math.sin(c.k * (c.dx * x + c.dy * y) - c.omega * t);
  }
  return h;
}

// Four-point buoyancy sample for a hull of half-length / half-beam
// (world units) heading along yaw. Returns heave (vertical offset),
// pitchSlope (rise per unit along the keel, bow-up positive) and
// roll (radians, starboard-down positive). Response factors below 1
// model hull inertia: the boat follows the sea, not every ripple.
export function sampleBuoyancy(x, y, yaw, t, scale = 1, halfLen = 42, halfBeam = 20) {
  const fx = Math.cos(yaw), fy = Math.sin(yaw);
  const rx = -fy, ry = fx; // starboard
  const bow = waveHeightAt(x + fx * halfLen, y + fy * halfLen, t, scale);
  const stern = waveHeightAt(x - fx * halfLen, y - fy * halfLen, t, scale);
  const star = waveHeightAt(x + rx * halfBeam, y + ry * halfBeam, t, scale);
  const port = waveHeightAt(x - rx * halfBeam, y - ry * halfBeam, t, scale);
  const heave = (bow + stern + star + port) / 4 * 0.88;
  const pitchSlope = Math.max(-0.22, Math.min(0.22,
    (bow - stern) / (halfLen * 2) * 0.82));
  const roll = Math.max(-0.30, Math.min(0.30,
    Math.atan2(port - star, halfBeam * 2) * 0.72));
  return { heave, pitchSlope, roll };
}
