// Original, procedurally drawn characters (no real person's likeness) for singers who
// don't want to show their face. Pure canvas drawing, size-relative. Self-contained.

export type AvatarKind = 'choir' | 'lamb' | 'dove';
export type AvatarLook = {
  kind: AvatarKind;
  skin: number;      // index into SKINS (choir)
  hair: 'short' | 'long' | 'bun' | 'curly';
  hairColor: number; // index into HAIRS
  robe: number;      // index into ROBES (choir robe / lamb & dove scarf)
};
export type AvatarPose = {
  mouth: number;     // 0 closed … 1 wide open
  blink: number;     // 0 open … 1 closed
  yaw: number;       // −1 … 1 (turn left/right)
  roll: number;      // −1 … 1 (head tilt)
  bounce: number;    // −1 … 1 (gentle up/down with the music)
  smile: number;     // 0 … 1
};

export const SKINS = ['#F6D7C3', '#EBC09F', '#C98E66', '#8D5A3B'];
export const HAIRS = ['#2B2118', '#6B4423', '#C69A5B', '#8C8C8C'];
export const ROBES = ['#1E5A42', '#7A1F2B', '#2C3E78', '#6B4E9B', '#B8860B'];
export const DEFAULT_LOOK: AvatarLook = { kind: 'choir', skin: 1, hair: 'short', hairColor: 0, robe: 0 };
export const REST: AvatarPose = { mouth: 0, blink: 0, yaw: 0, roll: 0, bounce: 0, smile: 0.4 };

export function isLook(v: unknown): v is AvatarLook {
  const l = v as AvatarLook;
  return !!l && ['choir', 'lamb', 'dove'].includes(l.kind) && ['short', 'long', 'bun', 'curly'].includes(l.hair)
    && [l.skin, l.hairColor, l.robe].every(n => Number.isInteger(n) && n >= 0) && l.skin < SKINS.length && l.hairColor < HAIRS.length && l.robe < ROBES.length;
}

const ink = '#2A211C';

function eyes(ctx: CanvasRenderingContext2D, s: number, p: AvatarPose, dx: number, y: number, gap: number, r: number) {
  for (const side of [-1, 1]) {
    const x = dx + side * gap;
    const open = Math.max(0.08, 1 - p.blink);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.8, r * open, 0, 0, Math.PI * 2);
    ctx.fill();
    if (open > 0.4) { // catch-light
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(x + r * 0.25, y - r * 0.35 * open, r * 0.28, 0, Math.PI * 2); ctx.fill();
    }
  }
  void s;
}

function mouth(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, p: AvatarPose) {
  const open = Math.max(0, Math.min(1, p.mouth));
  if (open < 0.06) { // closed smile
    ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, w * 0.12); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y - w * 0.35, w * 0.55, Math.PI * (0.2 - p.smile * 0.05), Math.PI * (0.8 + p.smile * 0.05)); ctx.stroke();
    return;
  }
  const h = w * (0.25 + open * 0.95);
  ctx.fillStyle = '#7A2E2E';
  ctx.beginPath(); ctx.ellipse(x, y + h * 0.2, w * (0.45 + open * 0.1), h * 0.55, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#E58A8A'; // tongue
  ctx.beginPath(); ctx.ellipse(x, y + h * 0.5, w * 0.28, h * 0.22, 0, 0, Math.PI * 2); ctx.fill();
}

function cheeks(ctx: CanvasRenderingContext2D, dx: number, y: number, gap: number, r: number) {
  ctx.fillStyle = 'rgba(232,120,120,0.35)';
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(dx + side * gap, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill() }
}

function robe(ctx: CanvasRenderingContext2D, cx: number, top: number, s: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.62, top + s * 0.85);
  ctx.quadraticCurveTo(cx - s * 0.55, top + s * 0.1, cx, top);
  ctx.quadraticCurveTo(cx + s * 0.55, top + s * 0.1, cx + s * 0.62, top + s * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFFFFF'; // collar
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.2, top + s * 0.02);
  ctx.quadraticCurveTo(cx, top + s * 0.26, cx + s * 0.2, top + s * 0.02);
  ctx.quadraticCurveTo(cx, top + s * 0.12, cx - s * 0.2, top + s * 0.02);
  ctx.fill();
}

/**
 * Draw the character centred at (cx, cy) where cy is the head centre and `s` the head diameter.
 * The shoulders extend about 0.85·s below the chin.
 */
export function drawAvatar(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, look: AvatarLook, pose: AvatarPose) {
  ctx.save();
  const by = cy + pose.bounce * s * 0.03;
  // body first (doesn't rotate with the head)
  if (look.kind === 'choir') robe(ctx, cx, by + s * 0.42, s * 1.15, ROBES[look.robe]);
  else {
    ctx.fillStyle = look.kind === 'lamb' ? '#F3EEE6' : '#F7F7F7';
    ctx.beginPath(); ctx.ellipse(cx, by + s * 0.95, s * 0.55, s * 0.5, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = ROBES[look.robe]; // scarf
    ctx.beginPath(); ctx.ellipse(cx, by + s * 0.5, s * 0.36, s * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  }

  ctx.translate(cx, by);
  ctx.rotate(pose.roll * 0.25);
  const fx = pose.yaw * s * 0.08; // face features shift with yaw
  const r = s / 2;

  if (look.kind === 'choir') {
    const hair = HAIRS[look.hairColor];
    // back hair
    ctx.fillStyle = hair;
    if (look.hair === 'long') {
      // back layer stays above the chin (the face covers its middle); strands fall beside the cheeks
      ctx.beginPath(); ctx.ellipse(0, -r * 0.15, r * 1.05, r * 0.98, 0, 0, Math.PI * 2); ctx.fill();
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.roundRect(side * r * 0.98 - r * 0.2, -r * 0.2, r * 0.4, r * 1.35, r * 0.2); ctx.fill() }
    }
    if (look.hair === 'bun') { ctx.beginPath(); ctx.arc(0, -r * 1.05, r * 0.38, 0, Math.PI * 2); ctx.fill() }
    if (look.hair === 'curly') for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95 + r * 0.05, r * 0.3, 0, Math.PI * 2); ctx.fill() }
    // face
    ctx.fillStyle = SKINS[look.skin];
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.92, r, 0, 0, Math.PI * 2); ctx.fill();
    // ears
    ctx.beginPath(); ctx.ellipse(-r * 0.92, r * 0.05, r * 0.14, r * 0.2, 0, 0, Math.PI * 2); ctx.ellipse(r * 0.92, r * 0.05, r * 0.14, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    // front hair / fringe
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.95, r * 0.55, 0, Math.PI, 0);
    ctx.quadraticCurveTo(r * 0.45, -r * 0.35 + fx * 0.2, 0, -r * 0.45);
    ctx.quadraticCurveTo(-r * 0.45, -r * 0.3, -r * 0.95, -r * 0.55);
    ctx.fill();
    eyes(ctx, s, pose, fx, r * 0.05, r * 0.36, r * 0.13);
    cheeks(ctx, fx, r * 0.35, r * 0.55, r * 0.14);
    mouth(ctx, fx, r * 0.5, r * 0.32, pose);
  } else if (look.kind === 'lamb') {
    ctx.fillStyle = '#FBF8F2'; // wool
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82 - r * 0.05, r * 0.36, 0, Math.PI * 2); ctx.fill() }
    ctx.fillStyle = '#E9D9C6'; // ears
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * r * 0.95, r * 0.05, r * 0.32, r * 0.14, side * 0.4, 0, Math.PI * 2); ctx.fill() }
    ctx.fillStyle = '#F1E4D3'; // face
    ctx.beginPath(); ctx.ellipse(fx * 0.5, r * 0.12, r * 0.62, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    eyes(ctx, s, pose, fx, r * 0.02, r * 0.27, r * 0.11);
    cheeks(ctx, fx, r * 0.32, r * 0.42, r * 0.12);
    ctx.fillStyle = '#8C6A5A'; // nose
    ctx.beginPath(); ctx.ellipse(fx, r * 0.3, r * 0.09, r * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    mouth(ctx, fx, r * 0.5, r * 0.26, pose);
  } else {
    ctx.fillStyle = '#FFFFFF'; // dove head
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.88, r * 0.95, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#DCE3E8'; ctx.lineWidth = r * 0.04; ctx.stroke();
    ctx.fillStyle = '#E9EEF2'; // crest
    ctx.beginPath(); ctx.ellipse(0, -r * 0.85, r * 0.22, r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    eyes(ctx, s, pose, fx, -r * 0.08, r * 0.34, r * 0.12);
    cheeks(ctx, fx, r * 0.22, r * 0.5, r * 0.12);
    // beak opens with singing
    const o = Math.max(0, Math.min(1, pose.mouth));
    ctx.fillStyle = '#F2A541';
    ctx.beginPath(); ctx.moveTo(fx - r * 0.2, r * 0.18); ctx.lineTo(fx + r * 0.2, r * 0.18); ctx.lineTo(fx, r * 0.36 - o * r * 0.05); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(fx - r * 0.16, r * 0.22 + o * r * 0.06); ctx.lineTo(fx + r * 0.16, r * 0.22 + o * r * 0.06); ctx.lineTo(fx, r * 0.34 + o * r * 0.28); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
