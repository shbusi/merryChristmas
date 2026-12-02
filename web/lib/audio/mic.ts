// Microphone pitch follower for sing-along feedback. Reads ~30 frames/s from an AnalyserNode
// and runs YIN on the main thread (≈1 ms per frame). Echo cancellation stays ON so the backing
// track coming out of the speakers is largely removed; earphones still give the best results.
import { hzToMidi, yin } from '../music/pitch';

export type MicSample = { t: number; midi: number };

export class MicPitch {
  private stream: MediaStream | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private buf = new Float32Array(2048);
  private timer = 0;

  constructor(private ctx: AudioContext) {}

  async start(onSample: (midi: number, clarity: number) => void) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.src.connect(this.analyser); // not connected to the speakers: no feedback
    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getFloatTimeDomainData(this.buf);
      const f = yin(this.buf, this.ctx.sampleRate, 70, 1000, 0.12);
      onSample(f.hz > 0 && f.clarity > 0.75 ? hzToMidi(f.hz) : NaN, f.clarity);
    };
    this.timer = window.setInterval(tick, 33);
  }

  /** Mic input latency to subtract when lining samples up with the song clock. */
  inputLatency(): number { return (this.ctx.baseLatency ?? 0.01) + 0.02 }

  stop() {
    clearInterval(this.timer);
    this.src?.disconnect();
    this.analyser?.disconnect();
    this.stream?.getTracks().forEach(t => t.stop());
    this.src = null; this.analyser = null; this.stream = null;
  }
}

/** Record ~seconds of steady singing and return a robust pitch (percentile of voiced frames). */
export async function measureNote(ctx: AudioContext, seconds: number, percentile: number, onLevel?: (midi: number) => void): Promise<number | null> {
  const mic = new MicPitch(ctx);
  const vals: number[] = [];
  await mic.start(m => { if (Number.isFinite(m)) { vals.push(m); onLevel?.(m) } });
  await new Promise(r => setTimeout(r, seconds * 1000));
  mic.stop();
  if (vals.length < 10) return null;
  vals.sort((a, b) => a - b);
  return vals[Math.min(vals.length - 1, Math.max(0, Math.round((vals.length - 1) * percentile)))];
}
