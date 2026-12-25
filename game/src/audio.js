// Synthesized WebAudio: soft wind, birdsong chirps and little chimes
// for towers, crystals and discoveries. No audio files anywhere.

export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startWind();
  }

  function startWind() {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    source.connect(filter).connect(windGain).connect(master);
    source.start();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain).connect(windGain.gain);
    lfo.start();
  }

  function tone(freq, at, dur, type = 'sine', gain = 0.16) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + at);
    env.gain.setValueAtTime(0, ctx.currentTime + at);
    env.gain.linearRampToValueAtTime(gain, ctx.currentTime + at + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + dur);
    osc.connect(env).connect(master);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + dur + 0.05);
  }

  function playEvent(name) {
    if (!ctx || !enabled) return;
    if (name === 'tower') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.13, 0.9, 'triangle', 0.2));
    } else if (name === 'crystal') {
      tone(1318.5, 0, 0.5, 'sine', 0.14);
      tone(1975.5, 0.08, 0.45, 'sine', 0.1);
    } else if (name === 'discover') {
      tone(783.99, 0, 0.5, 'triangle', 0.15);
      tone(1046.5, 0.12, 0.7, 'triangle', 0.15);
    } else if (name === 'mount' || name === 'board') {
      tone(392, 0, 0.3, 'triangle', 0.14);
      tone(587.33, 0.1, 0.4, 'triangle', 0.14);
    } else if (name === 'dismount' || name === 'ashore') {
      tone(587.33, 0, 0.3, 'triangle', 0.12);
      tone(392, 0.1, 0.4, 'triangle', 0.12);
    }
  }

  function chirp() {
    if (!ctx || !enabled) return;
    const base = 2200 + Math.random() * 900;
    tone(base, 0, 0.12, 'sine', 0.035);
    tone(base * 1.18, 0.14, 0.1, 'sine', 0.03);
  }

  let enabled = true;
  function setEnabled(on) {
    enabled = on;
    if (master) master.gain.value = on ? 0.5 : 0;
  }

  return { ensureStarted, playEvent, chirp, setEnabled, isEnabled: () => enabled };
}
