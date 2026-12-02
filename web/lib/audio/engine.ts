// Karaoke audio engine.
//
// Lag-free rules this follows:
//  1. One clock: AudioContext.currentTime. Lyrics read position() every animation
//     frame; nothing is driven by setTimeout or <audio>.currentTime.
//  2. Whole files are fetched and decoded before playback (MRs are a few MB),
//     so there is no mid-song buffering.
//  3. Key and tempo changes swap to pre-rendered files (server-side Rubber Band) at the
//     same song position with a short crossfade; no real-time DSP on the device.
//  4. Output latency (and a user offset for Bluetooth) is subtracted from the
//     lyric clock so highlights match what the singer hears.
//
// All public positions are in *song* seconds (the timing of lyrics and melody),
// even when playing a slowed practice version.

export type EngineOptions = {
  urlFor: (stem: string, key: number, rate: number) => string;
  hasGuide: boolean;
  parts?: string[];          // harmony guide stems, e.g. ['alto', 'tenor', 'bass']
  onEnded?: () => void;
};

const FADE = 0.03;           // seconds; crossfade on key change / pause to avoid clicks
const OTHERS = 0.3;          // level of the non-selected voices when a part is focused

export class KaraokeEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private voiceGains = new Map<string, GainNode>();
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private sources: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  private startedAt = 0;      // ctx time at which buffer offset 0 would have played
  private pausedAt = 0;       // song position while paused
  private _key = 0;
  private _rate = 1;
  private _playing = false;
  private _guideVol = 0.8;
  private _part: string | null = null;  // null = melody guide only
  private _solo = false;                // focused part only (others silent)
  private endTimer = 0;
  private listeners = new Set<() => void>();
  userOffsetMs = 0;           // + means lyrics should appear later (e.g. Bluetooth)
  duration = 0;               // song seconds

  constructor(private opts: EngineOptions) {}

  get key() { return this._key }
  get rate() { return this._rate }
  get playing() { return this._playing }
  get guideOn() { return this._guideVol > 0 }
  get guideVolume() { return this._guideVol }
  get part() { return this._part }
  get solo() { return this._solo }
  get parts() { return this.opts.parts ?? [] }

  /** Notified after play / pause / seek / key / tempo / guide / part changes (mirrored to live sessions). */
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  private emit() { for (const fn of this.listeners) { try { fn() } catch { /* listener errors stay local */ } } }

  /** Must be called from a user gesture (iOS Safari starts audio only after a tap). */
  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      for (const v of this.voices()) {
        const g = this.ctx.createGain();
        g.gain.value = this.voiceLevel(v);
        g.connect(this.master);
        this.voiceGains.set(v, g);
      }
    }
    return this.ctx;
  }

  private voices(): string[] { return [...(this.opts.hasGuide ? ['guide'] : []), ...this.parts] }

  /** Gain of a guide voice for the current volume / part focus. */
  private voiceLevel(v: string): number {
    const vol = this._guideVol;
    if (!this._part) return v === 'guide' ? vol : 0;
    if (v === this._part) return vol;
    return this._solo ? 0 : vol * OTHERS;
  }

  /** Stems that must be loaded to play: the MR, the melody guide, and the parts once one is chosen. */
  private stems(): string[] { return ['mr', ...(this.opts.hasGuide ? ['guide'] : []), ...(this._part ? this.parts : [])] }

  private load(stem: string, key: number, rate: number, onProgress?: (p: number) => void): Promise<AudioBuffer> {
    const id = `${stem}:${key}:${rate}`;
    let p = this.buffers.get(id);
    if (!p) {
      const ctx = this.ensureCtx();
      p = fetchWithProgress(this.opts.urlFor(stem, key, rate), onProgress).then(ab => ctx.decodeAudioData(ab));
      p.catch(() => this.buffers.delete(id)); // allow retry
      this.buffers.set(id, p);
    }
    return p;
  }

  /** Fetch + decode the current key (and warm neighbours so ± is instant). */
  /** Starting key, chosen before anything is loaded (a saved personal key or a worship-order key). */
  startIn(key: number) { if (!this.ctx && key >= -6 && key <= 6) this._key = key }

  async prepare(onProgress?: (p: number) => void): Promise<void> {
    this.ensureCtx();
    const stems = this.stems();
    const progress = new Array(stems.length).fill(0);
    const bufs = await Promise.all(stems.map((s, i) => this.load(s, this._key, this._rate, p => { progress[i] = p; onProgress?.(progress.reduce((a, b) => a + b, 0) / stems.length) })));
    this.duration = bufs[0].duration * this._rate;
    this.warm();
  }

  private warm() {
    if (this._rate !== 1) return;
    for (const k of [this._key - 1, this._key + 1]) if (k >= -6 && k <= 6) for (const s of this.stems()) this.load(s, k, 1).catch(() => {});
  }

  private outLatency(): number {
    const ctx = this.ctx;
    return ctx ? ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? ctx.baseLatency ?? 0) : 0;
  }

  /** Song position as it comes out of the speakers (output latency removed, no user offset). */
  audiblePosition(): number {
    if (!this.ctx || !this._playing) return this.pausedAt;
    return Math.max(0, (this.ctx.currentTime - this.startedAt - this.outLatency()) * this._rate);
  }

  /** Song position for lyric display: audible position minus the user's sync offset. */
  position(): number {
    return this._playing ? this.audiblePosition() - this.userOffsetMs / 1000 : this.pausedAt;
  }

  private rawPosition(): number {
    return this.ctx && this._playing ? (this.ctx.currentTime - this.startedAt) * this._rate : this.pausedAt;
  }

  /**
   * Audio for a live broadcast: the music (MR + guides, as heard) plus an optional microphone.
   * The music is delayed by `micLatencyS` so the singer's voice, which reaches the browser
   * late by the input latency, lands on the beat in the stream.
   */
  captureStream(opts: { mic?: MediaStream; micLatencyS?: number; micGain?: number } = {}) {
    const ctx = this.ensureCtx();
    const dest = ctx.createMediaStreamDestination();
    // Music + voice can sum past 0 dBFS; a fast limiter keeps the stream from clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.002; limiter.release.value = 0.15;
    // Chrome's compressor adds automatic makeup gain up to ~0 dBFS; trim it back for headroom.
    const trim = ctx.createGain();
    trim.gain.value = 0.6;
    limiter.connect(trim);
    trim.connect(dest);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = opts.mic ? Math.min(0.5, Math.max(0, opts.micLatencyS ?? 0.04)) : 0;
    this.master.connect(delay);
    delay.connect(limiter);
    let micSrc: MediaStreamAudioSourceNode | null = null;
    const micGain = ctx.createGain();
    micGain.gain.value = opts.micGain ?? 1;
    if (opts.mic) { micSrc = ctx.createMediaStreamSource(opts.mic); micSrc.connect(micGain); micGain.connect(limiter) }
    return {
      stream: dest.stream,
      setMicGain: (g: number) => micGain.gain.setTargetAtTime(g, ctx.currentTime, 0.02),
      dispose: () => {
        try { this.master.disconnect(delay) } catch { /* already */ }
        delay.disconnect(); micSrc?.disconnect(); micGain.disconnect(); limiter.disconnect(); trim.disconnect();
        opts.mic?.getTracks().forEach(t => t.stop());
      },
    };
  }

  /** The engine's AudioContext (created on demand), e.g. to analyse the microphone on the same clock. */
  audioContext(): AudioContext { return this.ensureCtx() }

  private async startAt(songSec: number) {
    const ctx = this.ensureCtx();
    if (ctx.state === 'suspended') await ctx.resume();
    const stems = this.stems();
    const bufs = await Promise.all(stems.map(s => this.load(s, this._key, this._rate)));
    const when = ctx.currentTime + 0.05; // schedule slightly ahead so all stems start sample-aligned
    this.stopSources(when);
    this.duration = bufs[0].duration * this._rate;
    const offset = Math.max(0, Math.min(songSec / this._rate, bufs[0].duration - 0.01));
    this.sources = bufs.map((buf, i) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(1, when + FADE);
      src.connect(gain);
      gain.connect(stems[i] === 'mr' ? this.master : this.voiceGains.get(stems[i])!);
      src.start(when, offset);
      return { src, gain };
    });
    this.startedAt = when - offset;
    this._playing = true;
    clearTimeout(this.endTimer);
    this.endTimer = window.setTimeout(() => this.handleEnd(), (bufs[0].duration - offset + 0.1) * 1000 + 50);
  }

  private stopSources(at?: number) {
    if (!this.ctx) return;
    const t = at ?? this.ctx.currentTime;
    for (const { src, gain } of this.sources) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + FADE);
      try { src.stop(t + FADE + 0.01) } catch { /* already stopped */ }
    }
    this.sources = [];
  }

  private handleEnd() {
    if (!this._playing || this.rawPosition() < this.duration - 0.05) return;
    this._playing = false;
    this.pausedAt = 0;
    this.opts.onEnded?.();
    this.emit();
  }

  async play() { if (!this._playing) { await this.startAt(this.pausedAt); this.emit() } }

  pause() {
    if (!this._playing) return;
    this.pausedAt = this.rawPosition();
    this._playing = false;
    clearTimeout(this.endTimer);
    this.stopSources();
    this.emit();
  }

  async seek(sec: number) {
    if (this._playing) await this.startAt(sec);
    else this.pausedAt = Math.max(0, Math.min(sec, this.duration || sec));
    this.emit();
  }

  /** Swap to another pre-rendered version (key and/or tempo) at the current song position. */
  private async swap(key: number, rate: number) {
    await Promise.all(this.stems().map(s => this.load(s, key, rate))); // keep playing the old one while loading
    const pos = this.rawPosition();
    this._key = key;
    this._rate = rate;
    if (this._playing) await this.startAt(pos);
    this.warm();
    this.emit();
  }

  async setKey(key: number) {
    if (key === this._key || key < -6 || key > 6) return;
    await this.swap(key, this._rate);
  }

  /** Practice tempo (1, 0.9, 0.8): pitch stays the same. */
  async setRate(rate: number) {
    if (rate === this._rate || ![1, 0.9, 0.8].includes(rate)) return;
    await this.swap(this._key, rate);
  }

  private applyLevels() {
    if (!this.ctx) return;
    for (const [v, g] of this.voiceGains) g.gain.setTargetAtTime(this.voiceLevel(v), this.ctx.currentTime, 0.03);
  }

  setGuideVolume(v: number) {
    this._guideVol = Math.max(0, Math.min(1, v));
    this.applyLevels();
    this.emit();
  }
  /** Back-compat: guide on/off. */
  setGuide(on: boolean) { this.setGuideVolume(on ? (this._guideVol || 0.8) : 0) }

  /** Focus a harmony part (null = melody only). Loads that key's part stems when first used. */
  async setPart(part: string | null, solo = this._solo) {
    if (part && !this.parts.includes(part)) return;
    const needLoad = !!part && !this._part;
    this._part = part;
    this._solo = solo;
    this.applyLevels();
    if (needLoad && this._playing) await this.startAt(this.rawPosition()); // bring the part stems in
    this.emit();
  }

  dispose() {
    this.listeners.clear();
    clearTimeout(this.endTimer);
    this.stopSources();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.buffers.clear();
    this.voiceGains.clear();
  }
}

async function fetchWithProgress(url: string, onProgress?: (p: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`media fetch failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total || !onProgress) return res.arrayBuffer();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length }
  return out.buffer;
}
