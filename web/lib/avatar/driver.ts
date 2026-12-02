// Turns signals into a smooth avatar pose. Three sources, best available wins:
//   camera  → face tracking (jaw, blinks, head turn) — opt-in, processed on-device only
//   voice   → microphone loudness (mouth) — no camera at all
//   melody  → the song's own notes (mouth opens on each sung note) — works with no devices
// Pure: the caller feeds signals each frame. Self-contained apart from types.
import type { AvatarPose } from './draw.ts';

export type FaceSignals = { jaw: number; blinkL: number; blinkR: number; yaw: number; roll: number; smile: number };
type Note = { t: number; d: number };

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/** Mouth target from the written melody: opens at each note start and relaxes through the note. */
export function melodyMouth(notes: Note[], t: number): number {
  let lo = 0, hi = notes.length - 1, i = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (notes[m].t <= t) { i = m; lo = m + 1 } else hi = m - 1 }
  if (i < 0) return 0;
  const n = notes[i];
  const into = t - n.t;
  if (into > n.d) return 0;
  const attack = Math.min(1, into / 0.06);
  const decay = 1 - 0.35 * clamp(into / Math.max(0.2, n.d));
  return 0.75 * attack * decay;
}

/** Map microphone RMS (0..~0.3) to a mouth opening with a noise floor. */
export const levelToMouth = (rms: number, floor = 0.012) => clamp((rms - floor) / 0.12);

export class AvatarDriver {
  pose: AvatarPose = { mouth: 0, blink: 0, yaw: 0, roll: 0, bounce: 0, smile: 0.4 };
  private nextBlink = 0;
  private blinkUntil = 0;

  /**
   * Advance one frame. `now` in ms (performance.now), `songT` in song seconds (null when stopped).
   * Pass whichever signals are available this frame.
   */
  update(now: number, songT: number | null, s: { face?: FaceSignals | null; level?: number | null; notes?: Note[] }) {
    const p = this.pose;
    if (s.face) {
      p.mouth = lerp(p.mouth, clamp(s.face.jaw * 1.6), 0.5);
      p.blink = lerp(p.blink, clamp((s.face.blinkL + s.face.blinkR) / 2 * 1.2), 0.6);
      p.yaw = lerp(p.yaw, clamp(s.face.yaw, -1, 1), 0.3);
      p.roll = lerp(p.roll, clamp(s.face.roll, -1, 1), 0.3);
      p.smile = lerp(p.smile, clamp(0.3 + s.face.smile), 0.2);
      p.bounce = lerp(p.bounce, 0, 0.1);
      return p;
    }
    // mouth: voice beats melody; melody only while the song plays
    const target = s.level != null ? levelToMouth(s.level) : songT != null && s.notes ? melodyMouth(s.notes, songT) : 0;
    p.mouth = lerp(p.mouth, target, target > p.mouth ? 0.55 : 0.25);
    // natural blinking every 2.5–5 s
    if (now > this.nextBlink) { this.blinkUntil = now + 140; this.nextBlink = now + 2500 + Math.random() * 2500 }
    p.blink = lerp(p.blink, now < this.blinkUntil ? 1 : 0, 0.5);
    // gentle sway while singing, still when stopped
    const sway = songT != null ? 1 : 0.3;
    p.roll = lerp(p.roll, Math.sin(now / 1400) * 0.25 * sway, 0.05);
    p.yaw = lerp(p.yaw, Math.sin(now / 2300) * 0.3 * sway, 0.05);
    p.bounce = songT != null ? Math.sin(now / 320) * 0.6 : lerp(p.bounce, 0, 0.1);
    p.smile = lerp(p.smile, 0.5, 0.05);
    return p;
  }
}

/** Loudness meter on a microphone stream (echo-cancelled so the backing track doesn't move the mouth). */
export class LevelMeter {
  private analyser: AnalyserNode;
  private src: MediaStreamAudioSourceNode;
  private buf = new Float32Array(1024);
  constructor(ctx: AudioContext, stream: MediaStream) {
    this.src = ctx.createMediaStreamSource(stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.src.connect(this.analyser);
  }
  rms(): number {
    this.analyser.getFloatTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
    return Math.sqrt(s / this.buf.length);
  }
  dispose() { this.src.disconnect(); this.analyser.disconnect() }
}
