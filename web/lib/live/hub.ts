// In-memory live session hub (single server process, like lib/store.ts).
// For multiple instances, replace with Redis pub/sub keeping the same functions.
import crypto from 'node:crypto';
import { IDLE, type LiveState } from './timeline';

type Session = { id: string; tokenHash: string; state: LiveState; subs: Set<(s: LiveState) => void>; touched: number };
const g = globalThis as unknown as { __liveHub?: Map<string, Session> };
const sessions = (g.__liveHub ||= new Map());
const TTL_MS = 12 * 60 * 60 * 1000;

const hash = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

function sweep() {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - s.touched > TTL_MS && s.subs.size === 0) sessions.delete(id);
}

export function createSession(): { id: string; controlToken: string } {
  sweep();
  const id = crypto.randomBytes(5).toString('hex');
  const controlToken = crypto.randomBytes(24).toString('base64url');
  sessions.set(id, { id, tokenHash: hash(controlToken), state: { ...IDLE, at: Date.now() }, subs: new Set(), touched: Date.now() });
  return { id, controlToken };
}

export const getState = (id: string) => sessions.get(id)?.state;

export function canControl(id: string, token: string | null | undefined): boolean {
  const s = sessions.get(id);
  if (!s || !token) return false;
  const a = Buffer.from(s.tokenHash), b = Buffer.from(hash(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Apply an update from the controller. `at` is the controller's estimate of server time. */
export function publish(id: string, u: Omit<LiveState, 'rev' | 'at'> & { at?: number }): LiveState | null {
  const s = sessions.get(id);
  if (!s) return null;
  const now = Date.now();
  // Trust the controller's clock-synced timestamp only when it's plausible.
  const at = typeof u.at === 'number' && Math.abs(u.at - now) < 5000 ? u.at : now;
  s.state = { songId: u.songId, key: u.key, guide: u.guide, playing: u.playing, position: u.position, track: u.track, sub: u.sub, pron: u.pron, rate: u.rate, part: u.part, at, rev: s.state.rev + 1 };
  s.touched = now;
  for (const fn of s.subs) fn(s.state);
  return s.state;
}

export function subscribe(id: string, fn: (s: LiveState) => void): (() => void) | null {
  const s = sessions.get(id);
  if (!s) return null;
  s.subs.add(fn);
  s.touched = Date.now();
  return () => { s.subs.delete(fn); s.touched = Date.now() };
}

export const viewerCount = (id: string) => sessions.get(id)?.subs.size ?? 0;
