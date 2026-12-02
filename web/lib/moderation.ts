// Chat rules (pure, tested). Keep worship chat safe without heavy machinery:
// length limit, no links (scams / spam), a configurable word list, and per-user pacing.

export const MAX_CHAT = 300;
export const SLOW_MS = { open: 2000, slow: 10000 } as const;
export const REPORTS_TO_HIDE = 3;
export const REACTIONS = ['amen', 'hallelujah', 'heart', 'peace'] as const;

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ly|me|kr|jp|cn|xyz|top|link|site|app)\b)/i;

/** Trim, collapse whitespace and invisible characters. */
export function cleanChat(text: string): string {
  return text.replace(/[​-‍﻿⁠]/g, '').replace(/\s+/g, ' ').trim();
}

export type ChatCheck = { ok: true; text: string } | { ok: false; code: 'empty' | 'long' | 'link' | 'word' };

export function checkChat(raw: string, blocked: string[] = []): ChatCheck {
  const text = cleanChat(raw);
  if (!text) return { ok: false, code: 'empty' };
  if ([...text].length > MAX_CHAT) return { ok: false, code: 'long' };
  if (LINK.test(text)) return { ok: false, code: 'link' };
  const folded = text.toLowerCase().replace(/[\s._\-*]/g, '');
  if (blocked.some(w => w && folded.includes(w.toLowerCase().replace(/[\s._\-*]/g, '')))) return { ok: false, code: 'word' };
  return { ok: true, text };
}

export const blockedWords = () => (process.env.BLOCKED_WORDS ?? '').split(',').map(s => s.trim()).filter(Boolean);

/** Per-key pacing: returns ms to wait (0 = allowed now) and records the attempt when allowed. */
export function makePacer() {
  const last = new Map<string, number>();
  return (key: string, gapMs: number, now = Date.now()) => {
    const prev = last.get(key);
    if (prev !== undefined && now - prev < gapMs) return gapMs - (now - prev);
    last.set(key, now);
    if (last.size > 50_000) for (const [k, t] of last) if (now - t > 60_000) last.delete(k);
    return 0;
  };
}
