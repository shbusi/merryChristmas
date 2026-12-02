// Minimal Standard MIDI File reader → melody notes (seconds). Handles format 0/1, running status,
// tempo changes. Takes the track/channel with the most notes and keeps its top voice. Self-contained.
import type { Note } from './notes.ts';

export function parseMidi(bytes: Uint8Array): Note[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const str = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (bytes.length < 14 || str(0) !== 'MThd') throw new Error('not a MIDI file');
  const nTracks = dv.getUint16(10);
  const division = dv.getUint16(12);
  if (division & 0x8000) throw new Error('SMPTE time not supported');
  let off = 8 + dv.getUint32(4);

  type Ev = { tick: number; kind: 'on' | 'off' | 'tempo'; ch: number; track: number; key: number; usPerQ?: number };
  const evs: Ev[] = [];
  for (let tr = 0; tr < nTracks && off + 8 <= bytes.length; tr++) {
    if (str(off) !== 'MTrk') break;
    const end = off + 8 + dv.getUint32(off + 4);
    let p = off + 8, tick = 0, status = 0;
    const vlq = () => { let v = 0; for (;;) { const b = bytes[p++]; v = (v << 7) | (b & 0x7f); if (!(b & 0x80)) return v } };
    while (p < end) {
      tick += vlq();
      let b = bytes[p];
      if (b & 0x80) { status = b; p++ } else b = status;
      const type = status & 0xf0, ch = status & 0x0f;
      if (status === 0xff) {
        const meta = bytes[p++]; const len = vlq();
        if (meta === 0x51 && len === 3) evs.push({ tick, kind: 'tempo', ch: 0, track: tr, key: 0, usPerQ: (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2] });
        p += len;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq();
      } else if (type === 0x90 || type === 0x80) {
        const key = bytes[p++], vel = bytes[p++];
        evs.push({ tick, kind: type === 0x90 && vel > 0 ? 'on' : 'off', ch, track: tr, key });
      } else {
        p += type === 0xc0 || type === 0xd0 ? 1 : 2;
      }
    }
    off = end;
  }

  // tick → seconds with the tempo map
  const tempos = evs.filter(e => e.kind === 'tempo').sort((a, b) => a.tick - b.tick);
  const toSec = (tick: number) => {
    let sec = 0, last = 0, us = 500000;
    for (const t of tempos) { if (t.tick > tick) break; sec += ((t.tick - last) / division) * us / 1e6; last = t.tick; us = t.usPerQ! }
    return sec + ((tick - last) / division) * us / 1e6;
  };

  // pick the voice (track+channel, drums excluded) with the most notes
  const count = new Map<string, number>();
  for (const e of evs) if (e.kind === 'on' && e.ch !== 9) count.set(`${e.track}:${e.ch}`, (count.get(`${e.track}:${e.ch}`) ?? 0) + 1);
  const voice = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!voice) return [];
  const mine = evs.filter(e => `${e.track}:${e.ch}` === voice && e.kind !== 'tempo').sort((a, b) => a.tick - b.tick || (a.kind === 'off' ? -1 : 1));

  const open = new Map<number, number>();
  const raw: Note[] = [];
  for (const e of mine) {
    if (e.kind === 'on') open.set(e.key, e.tick);
    else if (open.has(e.key)) {
      const s = open.get(e.key)!; open.delete(e.key);
      const t = toSec(s), d = toSec(e.tick) - t;
      if (d > 0.02) raw.push({ t: +t.toFixed(3), d: +d.toFixed(3), midi: e.key });
    }
  }
  // top voice: when notes overlap, keep the highest
  raw.sort((a, b) => a.t - b.t || b.midi - a.midi);
  const out: Note[] = [];
  for (const n of raw) {
    const prev = out[out.length - 1];
    if (prev && n.t < prev.t + prev.d - 0.01) {
      if (n.midi > prev.midi) { prev.d = +(n.t - prev.t).toFixed(3); if (prev.d <= 0.02) out.pop(); out.push(n) }
      continue;
    }
    out.push(n);
  }
  return out;
}
