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
