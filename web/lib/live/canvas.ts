// Karaoke frame renderer for live streams (1280×720 canvas, karaoke-style colour wipe).
import { stripRuby } from '../i18n/ruby.ts';
import { lineAt, type LyricLine } from '../lyrics.ts';
import { drawAvatar, type AvatarLook, type AvatarPose } from '../avatar/draw.ts';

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

export type FrameLabels = { brand: string; live: string; intro: (n: number) => string; meta: string };
export type FrameInfo = {
  title: string; lyrics: LyricLine[]; t: number; live: boolean; labels: FrameLabels;
  sub?: (string | null)[]; pron?: (string | null)[]; // per line, already plain text
  avatar?: { look: AvatarLook; pose: AvatarPose } | null; // character instead of the singer's face
};

const COLORS = { bg1: '#0E1F18', bg2: '#163A2B', ink: '#F4F1E6', dim: 'rgba(244,241,230,0.45)', soft: 'rgba(244,241,230,0.78)', gold: '#F2C14E', pine: '#7FD1A8' };
const DISPLAY = '"Gowun Batang", "Noto Serif CJK KR", "Noto Serif CJK JP", "Noto Serif CJK SC", "Noto Serif", Georgia, serif';
const BODY = '"Noto Sans KR", "Noto Sans CJK JP", "Noto Sans", system-ui, sans-serif';

function fitFont(ctx: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 700, family = DISPLAY): number {
  ctx.font = `${weight} ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  return w > max ? Math.floor(size * max / w) : size;
}

function plainSyl(s: { text: string; space: boolean }) { return stripRuby(s.text) + (s.space ? ' ' : '') }

function drawLine(ctx: CanvasRenderingContext2D, line: LyricLine, t: number, cx: number, y: number, maxW: number, size: number, active: boolean) {
  const full = line.syllables.map(plainSyl).join('');
  const px = fitFont(ctx, full, maxW, size);
  ctx.font = `700 ${px}px ${DISPLAY}`;
  const widths = line.syllables.map(s => ctx.measureText(plainSyl(s)).width);
  const textW = line.syllables.map(s => ctx.measureText(stripRuby(s.text)).width);
  const total = widths.reduce((a, b) => a + b, 0);
  const x0 = cx - total / 2;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.lineWidth = Math.max(4, px / 9);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineJoin = 'round';
  ctx.strokeText(full, x0, y);
  ctx.fillStyle = active ? COLORS.ink : COLORS.dim;
  ctx.fillText(full, x0, y);
  if (!active) return px;
  const ww = wipeWidth(widths, textW, wipe(line, t));
  if (ww > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y - px, ww, px * 2);
    ctx.clip();
    ctx.fillStyle = COLORS.gold;
    ctx.fillText(full, x0, y);
    ctx.restore();
  }
  return px;
}

function drawSmall(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number, maxW: number, size: number, color: string, italic = false) {
  const px = fitFont(ctx, text, maxW, size, 500, BODY);
  ctx.font = `${italic ? 'italic ' : ''}500 ${px}px ${BODY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(3, px / 8);
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.strokeText(text, cx, y);
  ctx.fillStyle = color;
  ctx.fillText(text, cx, y);
}

export function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number, f: FrameInfo) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, COLORS.bg1);
  g.addColorStop(1, COLORS.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.pine;
  ctx.font = `700 ${Math.round(h * 0.04)}px ${DISPLAY}`;
  ctx.fillText(f.labels.brand, w * 0.05, h * 0.1);
  const tx = w * 0.05 + ctx.measureText(f.labels.brand).width + h * 0.04;
  ctx.fillStyle = COLORS.ink;
  ctx.font = `500 ${Math.round(h * 0.035)}px ${BODY}`;
  ctx.fillText(f.title, tx, h * 0.1);
  ctx.fillStyle = COLORS.dim;
  ctx.font = `400 ${Math.round(h * 0.026)}px ${BODY}`;
  ctx.fillText(f.labels.meta, tx, h * 0.145);
  if (f.live) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#E5484D';
    ctx.font = `700 ${Math.round(h * 0.03)}px ${BODY}`;
    ctx.fillText(f.labels.live, w * 0.95, h * 0.1);
  }

  // with a character, it stands on the left and the lyrics move right
  if (f.avatar) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath(); ctx.ellipse(w * 0.18, h * 0.93, w * 0.13, h * 0.05, 0, 0, Math.PI * 2); ctx.fill();
    drawAvatar(ctx, w * 0.18, h * 0.48, h * 0.36, f.avatar.look, f.avatar.pose);
  }
  const cx = f.avatar ? w * 0.62 : w / 2;
  const li = lineAt(f.lyrics, f.t);
  const first = f.lyrics[0];
  const maxW = f.avatar ? w * 0.66 : w * 0.88;
  const extras = (i: number, y: number, size: number) => {
    let yy = y + size * 0.85;
    const pr = f.pron?.[i];
    if (pr) { drawSmall(ctx, pr, cx, yy, maxW, Math.round(size * 0.42), COLORS.soft, true); yy += size * 0.55 }
    const sb = f.sub?.[i];
    if (sb) drawSmall(ctx, sb, cx, yy, maxW, Math.round(size * 0.48), COLORS.pine);
  };
  if (li < 0 && first) {
    const left = Math.ceil(first.start - f.t);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = `700 ${Math.round(h * 0.05)}px ${DISPLAY}`;
    ctx.fillText(left > 0 ? f.labels.intro(left) : '', cx, h * 0.42);
    const size = Math.round(h * 0.075);
    drawLine(ctx, first, f.t, cx, h * 0.58, maxW, size, false);
    extras(0, h * 0.58, size);
    return;
  }
  const cur = f.lyrics[li];
  const next = f.lyrics[li + 1];
  const curDone = cur && f.t > cur.end + 0.4;
  const hasExtras = !!(f.sub?.some(Boolean) || f.pron?.some(Boolean));
  const size = Math.round(h * (hasExtras ? 0.075 : 0.085));
  if (cur && !curDone) {
    drawLine(ctx, cur, f.t, cx, h * 0.5, maxW, size, true);
    extras(li, h * 0.5, size);
  }
  if (next) {
    const y = curDone ? h * 0.5 : h * (hasExtras ? 0.8 : 0.72);
    const active = !!curDone && f.t >= next.start - 0.01;
    drawLine(ctx, next, f.t, cx, y, maxW, curDone ? size : Math.round(size * 0.8), active);
    if (curDone) extras(li + 1, y, size);
  }
}
