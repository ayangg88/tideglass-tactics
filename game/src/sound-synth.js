// Tiny WebAudio synth: splashes, hits, chimes and a gentle ambient pad.
// No audio files — every sound is generated. Starts on first user gesture.

let ctx = null;
let master = null;
let muted = false;
let padNodes = null;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startAmbientPad();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.25, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, filterFreq, vol = 0.2, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = filterFreq;
  const gain = ctx.createGain(); gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

export const sfx = {
  select: () => tone(660, 0.08, 'triangle', 0.12),
  move: () => { noiseBurst(0.22, 900, 0.14); tone(220, 0.18, 'sine', 0.06, 140); },
  hit: () => { noiseBurst(0.14, 2400, 0.28); tone(160, 0.16, 'square', 0.14, 70); },
  crit: () => { noiseBurst(0.25, 3200, 0.34); tone(90, 0.3, 'square', 0.2, 45); },
  miss: () => noiseBurst(0.2, 1600, 0.12),
  shoot: () => { tone(900, 0.14, 'sawtooth', 0.08, 300); noiseBurst(0.1, 3000, 0.1); },
  heal: () => { tone(880, 0.25, 'sine', 0.16); tone(1320, 0.35, 'sine', 0.14, null, 0.1); },
  shield: () => tone(392, 0.3, 'triangle', 0.18, 523),
  push: () => { noiseBurst(0.3, 600, 0.24); tone(140, 0.3, 'sine', 0.16, 60); },
  death: () => { tone(320, 0.5, 'triangle', 0.2, 60); noiseBurst(0.4, 500, 0.18); },
  turn: () => tone(523, 0.12, 'triangle', 0.12),
  victory: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.45, 'triangle', 0.2, null, i * 0.14)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, 'triangle', 0.18, null, i * 0.18)),
};

function startAmbientPad() {
  if (!ctx || padNodes) return;
  const gain = ctx.createGain();
  gain.gain.value = 0.03; // barely-there sea pad under the action
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 700;
  [110, 164.8, 220].forEach((f) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine'; osc.frequency.value = f;
    osc.connect(filter); osc.start();
  });
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 260;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();
  filter.connect(gain).connect(master);
  padNodes = { gain };
}
