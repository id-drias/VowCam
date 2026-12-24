/**
 * The camera's noises, synthesised so there is nothing to download. Browsers only
 * allow sound after a tap, which is exactly when the shutter makes one.
 */
let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function ready(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  if (!noise) {
    noise = context.createBuffer(1, context.sampleRate * 0.2, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  return context;
}

function click(ctx: AudioContext, at: number, options: { frequency: number; q: number; length: number; volume: number }): void {
  const source = ctx.createBufferSource();
  source.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = options.frequency;
  filter.Q.value = options.q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(options.volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + options.length);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(at, Math.random() * 0.1, options.length + 0.02);
}

/** Cheap plastic shutter: a snap, then the spring settling. */
export function playShutter(): void {
  const ctx = ready();
  if (!ctx) return;
  const now = ctx.currentTime;
  click(ctx, now, { frequency: 2600, q: 0.8, length: 0.045, volume: 0.9 });
  click(ctx, now + 0.055, { frequency: 1400, q: 1.1, length: 0.06, volume: 0.55 });
}

/** The thumb wheel: a run of small ratchet clicks. */
export function playWind(): void {
  const ctx = ready();
  if (!ctx) return;
  const start = ctx.currentTime + 0.16;
  for (let tooth = 0; tooth < 9; tooth++) {
    click(ctx, start + tooth * 0.058, { frequency: 3300 + (tooth % 2) * 500 + tooth * 40, q: 3, length: 0.018, volume: 0.28 });
  }
}

export function vibrateShutter(): void {
  navigator.vibrate?.([22, 110, 7, 50, 7, 50, 7, 50, 7, 50, 7]);
}
