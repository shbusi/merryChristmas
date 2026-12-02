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

// same warm dark stage + gold as the site (app/globals.css tokens)
const COLORS = { bg: '#100E0B', glow: '#2E2516', ink: '#F5EFE0', dim: 'rgba(245,239,224,0.42)', soft: 'rgba(245,239,224,0.78)', muted: '#A89F8C', gold: '#F0C24F', pine: '#7FD1A8', live: '#E5484D' };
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
  // stage: near-black with a warm light from above and darker corners
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w / 2, -h * 0.15, 0, w / 2, -h * 0.15, h * 1.15);
  glow.addColorStop(0, COLORS.glow);
  glow.addColorStop(1, 'rgba(16,14,11,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  const vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, w * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // header: gold mark + brand, then the song
  const top = h * 0.1, r = h * 0.024, mx = w * 0.05 + r;
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = Math.max(2, h * 0.004);
  ctx.beginPath(); ctx.arc(mx, top - r * 0.55, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = COLORS.gold;
  ctx.beginPath(); // flame
  ctx.moveTo(mx, top - r * 1.2);
  ctx.bezierCurveTo(mx + r * 0.75, top - r * 0.6, mx + r * 0.5, top + r * 0.05, mx, top + r * 0.05);
  ctx.bezierCurveTo(mx - r * 0.5, top + r * 0.05, mx - r * 0.75, top - r * 0.6, mx, top - r * 1.2);
  ctx.fill();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.ink;
  ctx.font = `700 ${Math.round(h * 0.04)}px ${DISPLAY}`;
  const bx = mx + r + h * 0.016;
  ctx.fillText(f.labels.brand, bx, top);
  const sx = bx + ctx.measureText(f.labels.brand).width + h * 0.03;
  ctx.fillStyle = 'rgba(245,239,224,0.18)';
  ctx.fillRect(sx, top - h * 0.034, Math.max(1, h * 0.002), h * 0.044);
  const tx = sx + h * 0.03;
  const titleMax = w * 0.95 - tx - (f.live ? h * 0.2 : 0);
  ctx.fillStyle = COLORS.ink;
  ctx.font = `500 ${fitFont(ctx, f.title, titleMax, Math.round(h * 0.035), 500, BODY)}px ${BODY}`;
  ctx.fillText(f.title, tx, top);
  ctx.fillStyle = COLORS.muted;
  ctx.font = `400 ${fitFont(ctx, f.labels.meta, titleMax, Math.round(h * 0.026), 400, BODY)}px ${BODY}`;
  ctx.fillText(f.labels.meta, tx, h * 0.145);
  if (f.live) {
    ctx.font = `700 ${Math.round(h * 0.026)}px ${BODY}`;
    const lw = ctx.measureText(f.labels.live).width, ph = h * 0.05, pw = lw + h * 0.045, px = w * 0.95 - pw, py = top - ph * 0.72;
    ctx.fillStyle = COLORS.live;
    ctx.beginPath(); ctx.roundRect(px, py, pw, ph, ph / 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(f.labels.live, px + pw / 2, py + ph / 2 + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  // thin gold progress line along the bottom edge
  const endT = f.lyrics.length ? f.lyrics[f.lyrics.length - 1].end : 0;
  if (endT > 0) {
    ctx.fillStyle = 'rgba(245,239,224,0.08)';
    ctx.fillRect(0, h - h * 0.008, w, h * 0.008);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(0, h - h * 0.008, w * Math.max(0, Math.min(1, f.t / endT)), h * 0.008);
  }

  // with a character, it stands on the left and the lyrics move right
  if (f.avatar) {
    ctx.fillStyle = 'rgba(240,194,79,0.07)';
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
