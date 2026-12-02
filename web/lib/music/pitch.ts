// Pitch detection (YIN, de Cheveigné & Kawahara 2002). Pure, works in the browser (mic)
// and on the server (melody extraction from guide tracks). Self-contained.

export type PitchFrame = { hz: number; clarity: number }; // clarity 0..1 (1 = perfectly periodic)

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Estimate f0 of one frame. `buf.length` should be ≥ 2 × the longest period searched.
 * Returns hz = 0 when the frame isn't clearly pitched.
 */
export function yin(buf: Float32Array, sampleRate: number, minHz = 65, maxHz = 1100, threshold = 0.15): PitchFrame {
  const W = Math.floor(buf.length / 2);
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz));
  const tauMax = Math.min(W - 1, Math.ceil(sampleRate / minHz));
  if (tauMax <= tauMin) return { hz: 0, clarity: 0 };
  // silence gate
  let energy = 0;
  for (let i = 0; i < W; i++) energy += buf[i] * buf[i];
  if (energy / W < 1e-6) return { hz: 0, clarity: 0 };

  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; sum += x * x }
    d[tau] = sum;
  }
  // cumulative mean normalized difference
  let running = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) { running += d[tau]; d[tau] = running ? (d[tau] * tau) / running : 1 }

  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < threshold) {
      while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) {
    // no dip under threshold: take the global minimum but report low clarity
    let best = tauMin;
    for (let t = tauMin; t <= tauMax; t++) if (d[t] < d[best]) best = t;
    if (d[best] > 0.35) return { hz: 0, clarity: Math.max(0, 1 - d[best]) };
    tau = best;
  }
  // parabolic interpolation around the dip
  const a = d[tau - 1] ?? d[tau], b = d[tau], c = d[tau + 1] ?? d[tau];
  const den = a + c - 2 * b;
  const shift = den !== 0 ? (a - c) / (2 * den) : 0;
  const period = tau + Math.max(-1, Math.min(1, shift));
  return { hz: sampleRate / period, clarity: Math.max(0, Math.min(1, 1 - b)) };
}

/** f0 track over a whole signal: one value per hop (midi, or NaN when unvoiced). */
export function pitchTrack(signal: Float32Array, sampleRate: number, hop = Math.round(sampleRate / 100), win = 1024): { hopSec: number; midi: Float32Array } {
  const n = Math.max(0, Math.floor((signal.length - win) / hop) + 1);
  const midi = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = yin(signal.subarray(i * hop, i * hop + win), sampleRate);
    midi[i] = f.hz > 0 && f.clarity > 0.7 ? hzToMidi(f.hz) : NaN;
  }
  return { hopSec: hop / sampleRate, midi };
}
