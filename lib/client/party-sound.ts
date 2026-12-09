// Party screen sound cues: Web Audio tones made in code (no sound files, no new dependencies).
// Off on every page load. Only a click on the party screen's Sound button turns it on (browsers, iOS above all,
// only start audio from a click). Each cue stays quiet (peak gain 0.18 or less), lasts under 600 ms, and does
// nothing when sound is off, the browser has no Web Audio, or the audio is paused.

let enabled = false;
let ctx: AudioContext | null = null;

function audioCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ?? null;
}

export function soundOn(): boolean {
  return enabled;
}

/** Call from inside a click handler: that is when the browser lets audio start. */
export function setSound(on: boolean): void {
  enabled = on;
  try {
    if (on) {
      if (!ctx) {
        const C = audioCtor();
        if (!C) return;
        ctx = new C();
      }
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    } else if (ctx && ctx.state === 'running') {
      void ctx.suspend().catch(() => undefined);
    }
  } catch {
    // no sound is fine
  }
}

function live(): AudioContext | null {
  return enabled && ctx && ctx.state === 'running' ? ctx : null;
}

function tone(c: AudioContext, freq: number, at: number, dur: number, peak: number, type: OscillatorType = 'triangle') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function noise(c: AudioContext, at: number, dur: number, peak: number) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(5000, at);
  const g = c.createGain();
  g.gain.setValueAtTime(peak, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(hp).connect(g).connect(c.destination);
  src.start(at);
  src.stop(at + dur + 0.01);
}

/** A catch: a cowbell "ka" and two quick bright notes (about 150 ms). */
export function ding(): void {
  const c = live();
  if (!c) return;
  try {
    const t = c.currentTime + 0.01;
    noise(c, t, 0.04, 0.12);
    tone(c, 1318, t, 0.07, 0.16);
    tone(c, 1760, t + 0.07, 0.07, 0.16);
  } catch {
    // ignore
  }
}

/** The biggest catch: a short drum roll, 6 hits in 360 ms. */
export function crown(): void {
  const c = live();
  if (!c) return;
  try {
    const t = c.currentTime + 0.01;
    for (let i = 0; i < 6; i++) tone(c, i % 2 ? 262 : 196, t + i * 0.06, 0.055, 0.18);
  } catch {
    // ignore
  }
}

/** All caught: a rising three-note call, the last note held (about 580 ms). */
export function fanfare(): void {
  const c = live();
  if (!c) return;
  try {
    const t = c.currentTime + 0.01;
    tone(c, 523, t, 0.14, 0.15);
    tone(c, 659, t + 0.14, 0.14, 0.15);
    tone(c, 784, t + 0.28, 0.3, 0.15);
  } catch {
    // ignore
  }
}
