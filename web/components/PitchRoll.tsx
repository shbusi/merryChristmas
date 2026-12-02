'use client';
// Scrolling pitch guide: melody notes as bars (height = pitch, length = duration), a playhead,
// and the singer's own pitch as dots. Drawn on a canvas in its own animation loop.
import { useEffect, useRef } from 'react';
import { foldToward, noteAt, noteLabel, type Notation, type Note } from '@/lib/music/notes';
import type { MicSample } from '@/lib/audio/mic';

type Props = {
  notes: Note[];
  keyShift: number;
  doPc: number;            // at key 0
  notation: Notation;
  locale: string;
  getTime: () => number;   // song seconds
  samples: React.MutableRefObject<MicSample[]>;
  ariaLabel: string;
};

const PAST = 1.5, AHEAD = 4.5; // seconds visible around the playhead

export default function PitchRoll({ notes, keyShift, doPc, notation, locale, getTime, samples, ariaLabel }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const props = useRef({ notes, keyShift, doPc, notation, locale, getTime });
  props.current = { notes, keyShift, doPc, notation, locale, getTime };

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    const draw = () => {
      const { notes: ns, keyShift: k, doPc: dp, notation: nt, locale: lc, getTime: gt } = props.current;
      const css = getComputedStyle(c);
      const color = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
      const ink = color('--ink', '#1A2721'), muted = color('--muted', '#5A6A62'), pine = color('--pine', '#1E5A42'),
        gold = color('--gold', '#8A5E00'), line = color('--line', '#D8E1DB'), bg = color('--bg', '#F3F6F3');
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const t = gt();
      let lo = Infinity, hi = -Infinity;
      for (const n of ns) { lo = Math.min(lo, n.midi + k); hi = Math.max(hi, n.midi + k) }
      if (!Number.isFinite(lo)) { lo = 60; hi = 72 }
      lo -= 2; hi += 2;
      const rowH = Math.max(4, (h - 8) / (hi - lo + 1));
      const y = (m: number) => h - 4 - (m - lo + 1) * rowH;
      const x = (s: number) => ((s - (t - PAST)) / (PAST + AHEAD)) * w;

      // octave guide lines on "do"
      ctx.strokeStyle = line; ctx.lineWidth = 1;
      for (let m = Math.ceil(lo); m <= hi; m++) {
        if ((((m - k) % 12) + 12) % 12 === dp) { ctx.beginPath(); ctx.moveTo(0, y(m) + rowH / 2); ctx.lineTo(w, y(m) + rowH / 2); ctx.stroke() }
      }

      const cur = noteAt(ns, t);
      ctx.font = `700 11px system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      for (const n of ns) {
        const x0 = x(n.t), x1 = x(n.t + n.d);
        if (x1 < 0 || x0 > w) continue;
        const m = n.midi + k, yy = y(m), bh = Math.max(14, rowH * 1.6);
        ctx.fillStyle = n === cur ? gold : n.t + n.d < t ? pine : muted;
        ctx.globalAlpha = n === cur ? 1 : n.t + n.d < t ? 0.55 : 0.75;
        const r = Math.min(bh / 2, 6);
        ctx.beginPath();
        ctx.roundRect(x0 + 1, yy + rowH / 2 - bh / 2, Math.max(3, x1 - x0 - 2), bh, r);
        ctx.fill();
        ctx.globalAlpha = 1;
        const label = noteLabel(m, nt, (dp + k + 120) % 12, lc);
        if (label && x1 - x0 > ctx.measureText(label).width + 6) {
          ctx.fillStyle = bg;
          ctx.fillText(label, x0 + 4, yy + rowH / 2);
        }
      }

      // singer's pitch: dots, folded to the octave of the written note
      const ss = samples.current;
      for (let i = ss.length - 1; i >= 0; i--) {
        const s = ss[i];
        if (s.t < t - PAST) break;
        if (!Number.isFinite(s.midi) || s.t > t + 0.1) continue;
        const target = noteAt(ns, s.t);
        const m = target ? foldToward(s.midi, target.midi + k) : s.midi;
        const ok = target && Math.abs(m - (target.midi + k)) <= 0.6;
        ctx.fillStyle = ok ? pine : '#E5484D';
        ctx.beginPath(); ctx.arc(x(s.t), y(m) + rowH / 2, 2.6, 0, Math.PI * 2); ctx.fill();
      }

      // playhead
      ctx.strokeStyle = ink; ctx.globalAlpha = 0.6; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x(t), 0); ctx.lineTo(x(t), h); ctx.stroke();
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [samples]);

  return <canvas ref={ref} className="pitch-roll" role="img" aria-label={ariaLabel} />;
}
