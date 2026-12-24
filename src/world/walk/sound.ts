/** Soft synthesized footsteps (no asset files). Off by default; the first enable creates the audio context on a user gesture. */
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
export const sound = { enabled: false };

export function setSound(on: boolean): void {
  sound.enabled = on;
  if (on && !ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    // A short fixed noise burst, generated from a tiny LCG so it is the same every run.
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate);
    const d = noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      d[i] = ((s / 4294967296) * 2 - 1) * Math.exp(-i / (d.length * 0.22));
    }
  }
  if (on) void ctx?.resume();
}

export function playStep(running: boolean, variant: number): void {
  if (!sound.enabled || !ctx || !noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.85 + (variant % 3) * 0.08 + (running ? 0.15 : 0);
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 900;
  const g = ctx.createGain();
  g.gain.value = running ? 0.09 : 0.06;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
}

/** A two-tone bicycle bell (a pair of short sine pings). Silent unless sound is on. */
export function playBell(): void {
  if (!sound.enabled || !ctx) return;
  const now = ctx.currentTime;
  for (const [freq, at] of [[1568, 0], [2093, 0.09]] as const) {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now + at);
    g.gain.exponentialRampToValueAtTime(0.12, now + at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.5);
    o.connect(g).connect(ctx.destination);
    o.start(now + at);
    o.stop(now + at + 0.55);
  }
}

/** A soft wooden creak, for carts and the tricycle's frame under load. Silent unless sound is on. */
export function playCreak(strength: number): void {
  if (!sound.enabled || !ctx) return;
  const now = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(140 + strength * 40, now);
  o.frequency.linearRampToValueAtTime(95 + strength * 30, now + 0.18);
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.03 * Math.min(1, strength), now + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  o.connect(f).connect(g).connect(ctx.destination);
  o.start(now);
  o.stop(now + 0.25);
}

/** Feeding an animal (D-106): three soft crunches, then a bright little chirp of thanks. Silent unless sound is on. */
export function playMunch(): void {
  if (!sound.enabled || !ctx || !noise) return;
  const now = ctx.currentTime;
  for (let k = 0; k < 3; k++) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 1.3 + k * 0.12;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.value = 0.07;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(now + 0.35 + k * 0.28);
  }
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(880, now + 1.4);
  o.frequency.exponentialRampToValueAtTime(1320, now + 1.55);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now + 1.4);
  g.gain.exponentialRampToValueAtTime(0.08, now + 1.43);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 1.7);
  o.connect(g).connect(ctx.destination);
  o.start(now + 1.4);
  o.stop(now + 1.75);
}

/** A soft patter of water from the can (filtered noise bursts over the pour), then a little chime as the flowers open. */
export function playPour(): void {
  if (!sound.enabled || !ctx || !noise) return;
  const now = ctx.currentTime;
  for (let k = 0; k < 12; k++) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.7 + (k % 4) * 0.09;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 2200;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(now + 0.2 + k * 0.17);
  }
  [1046, 1318, 1568].forEach((hz, i) => {
    const o = ctx!.createOscillator();
    o.type = "sine";
    const t = now + 2.3 + i * 0.09;
    o.frequency.setValueAtTime(hz, t);
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(ctx!.destination);
    o.start(t);
    o.stop(t + 0.55);
  });
}

/** A fruit coming off its stalk (D-118): a short low pop, then a soft rustle of leaves. */
export function playPluck(): void {
  if (!sound.enabled || !ctx || !noise) return;
  const now = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(420, now);
  o.frequency.exponentialRampToValueAtTime(180, now + 0.09);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  o.connect(g).connect(ctx.destination);
  o.start(now);
  o.stop(now + 0.14);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8;
  const f = ctx.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 2600;
  const r = ctx.createGain();
  r.gain.setValueAtTime(0.0001, now + 0.05);
  r.gain.exponentialRampToValueAtTime(0.035, now + 0.1);
  r.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  src.connect(f).connect(r).connect(ctx.destination);
  src.start(now + 0.05);
  src.stop(now + 0.5);
}

/** Coins changing hands (D-122): two bright metallic pings, a third higher for a big sum. */
export function playCoin(big = false): void {
  if (!sound.enabled || !ctx) return;
  const now = ctx.currentTime;
  (big ? [1568, 2093, 2637] : [1568, 2093]).forEach((hz, i) => {
    const t = now + i * 0.07;
    const o = ctx!.createOscillator();
    o.type = "triangle";
    o.frequency.value = hz;
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(ctx!.destination);
    o.start(t);
    o.stop(t + 0.27);
  });
}
