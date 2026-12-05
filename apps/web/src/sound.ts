// Small sounds made on the spot (no files): a pen tap for a dot, a rising
// pair of notes for a capture.
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(a: AudioContext, freq: number, start: number, length: number, gain: number, type: OscillatorType): void {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + length);
  o.connect(g).connect(a.destination);
  o.start(start);
  o.stop(start + length);
}

export function playSound(kind: 'dot' | 'capture'): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  if (kind === 'dot') {
    tone(a, 1400, t, 0.04, 0.08, 'triangle');
    tone(a, 380, t, 0.06, 0.05, 'sine');
  } else {
    tone(a, 660, t, 0.18, 0.09, 'sine');
    tone(a, 990, t + 0.09, 0.25, 0.08, 'sine');
  }
}
