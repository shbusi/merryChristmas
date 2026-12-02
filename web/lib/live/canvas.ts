// Karaoke frame renderer for live streams (1280×720 canvas, karaoke-style colour wipe).
import { lineAt, type LyricLine } from '../lyrics.ts';

/** How far the wipe has progressed through a line: syllable index + fraction inside it. */
export function wipe(line: LyricLine, t: number): { idx: number; frac: number } {
  const s = line.syllables;
  if (t < line.start) return { idx: -1, frac: 0 };
  for (let i = 0; i < s.length; i++) {
    if (t < s[i].end) return { idx: i, frac: t <= s[i].start ? 0 : Math.min(1, (t - s[i].start) / Math.max(0.01, s[i].end - s[i].start)) };
  }
  return { idx: s.length, frac: 0 };
}

/** Pixel width of the coloured part, given per-syllable widths (text + following space). */
export function wipeWidth(widths: number[], textWidths: number[], w: { idx: number; frac: number }): number {
  let x = 0;
  for (let i = 0; i < Math.min(w.idx, widths.length); i++) x += widths[i];
  if (w.idx >= 0 && w.idx < widths.length) x += textWidths[w.idx] * w.frac;
  return x;
}

export type FrameInfo = { title: string; creator: string; lyrics: LyricLine[]; t: number; keyLabel: string; live: boolean };

const COLORS = { bg1: '#0E1F18', bg2: '#163A2B', ink: '#F4F1E6', dim: 'rgba(244,241,230,0.45)', gold: '#F2C14E', pine: '#7FD1A8' };
const DISPLAY = '"Gowun Batang", "Nanum Myeongjo", Georgia, serif';
const BODY = '"Noto Sans KR", "Apple SD Gothic Neo", system-ui, sans-serif';

function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, size: number): number {
  ctx.font = `700 ${size}px ${DISPLAY}`;
  const w = ctx.measureText(text).width;
  return w > max ? Math.floor(size * max / w) : size;
}

function drawLine(ctx: CanvasRenderingContext2D, line: LyricLine, t: number, cx: number, y: number, maxW: number, size: number, active: boolean) {
  const full = line.syllables.map(s => s.text + (s.space ? ' ' : '')).join('');
  const px = fitFont(ctx, full, maxW, size);
  ctx.font = `700 ${px}px ${DISPLAY}`;
  const widths = line.syllables.map(s => ctx.measureText(s.text + (s.space ? ' ' : '')).width);
  const textW = line.syllables.map(s => ctx.measureText(s.text).width);
  const total = widths.reduce((a, b) => a + b, 0);
  const x0 = cx - total / 2;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  // outline so text reads over any video background
  ctx.lineWidth = Math.max(4, px / 9);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineJoin = 'round';
  ctx.strokeText(full, x0, y);
  ctx.fillStyle = active ? COLORS.ink : COLORS.dim;
  ctx.fillText(full, x0, y);
  if (!active) return;
  const ww = wipeWidth(widths, textW, wipe(line, t));
  if (ww <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y - px, ww, px * 2);
  ctx.clip();
  ctx.fillStyle = COLORS.gold;
  ctx.fillText(full, x0, y);
  ctx.restore();
}

export function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number, f: FrameInfo) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, COLORS.bg1);
  g.addColorStop(1, COLORS.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // header
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.pine;
  ctx.font = `700 ${Math.round(h * 0.04)}px ${DISPLAY}`;
  ctx.fillText('찬양방', w * 0.05, h * 0.1);
  ctx.fillStyle = COLORS.ink;
  ctx.font = `500 ${Math.round(h * 0.035)}px ${BODY}`;
  ctx.fillText(f.title, w * 0.05 + h * 0.2, h * 0.1);
  ctx.fillStyle = COLORS.dim;
  ctx.font = `400 ${Math.round(h * 0.026)}px ${BODY}`;
  ctx.fillText(`${f.creator.replace(/^예시:\s*/, '')} · 키 ${f.keyLabel}`, w * 0.05 + h * 0.2, h * 0.145);
  if (f.live) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#E5484D';
    ctx.font = `700 ${Math.round(h * 0.03)}px ${BODY}`;
    ctx.fillText('● LIVE', w * 0.95, h * 0.1);
  }

  // lyrics: current line + next line, centred in the lower half
  const li = lineAt(f.lyrics, f.t);
  const first = f.lyrics[0];
  const maxW = w * 0.88;
  if (li < 0 && first) {
    const left = Math.ceil(first.start - f.t);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = `700 ${Math.round(h * 0.05)}px ${DISPLAY}`;
    ctx.fillText(left > 0 ? `♪ 전주 · ${left}` : '', w / 2, h * 0.5);
    drawLine(ctx, first, f.t, w / 2, h * 0.7, maxW, Math.round(h * 0.075), false);
    return;
  }
  const cur = f.lyrics[li];
  const next = f.lyrics[li + 1];
  const curDone = cur && f.t > cur.end + 0.4;
  if (cur && !curDone) drawLine(ctx, cur, f.t, w / 2, h * 0.58, maxW, Math.round(h * 0.085), true);
  if (next) drawLine(ctx, next, f.t, w / 2, curDone ? h * 0.58 : h * 0.76, maxW, Math.round(h * 0.07), curDone && f.t >= next.start - 0.01);
}
