// Shared helpers for live rooms (server only).
import crypto from 'node:crypto';
import path from 'node:path';
import type { Room } from '../store';

export const LIVE_HLS_DIR = process.env.LIVE_HLS_DIR || path.join(process.env.DATA_DIR || path.join(process.cwd(), '.data'), 'live');
export const roomDir = (id: string) => path.join(LIVE_HLS_DIR, id);

export function canWatch(room: Room, key: string | null | undefined): boolean {
  if (room.visibility === 'public') return true;
  if (!key || !room.inviteKey) return false;
  const a = Buffer.from(room.inviteKey), b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function playbackUrl(room: Room): string {
  return room.provider === 'cloudflare' && room.cf ? room.cf.playback : `/live-hls/${room.id}/index.m3u8`;
}

/** What a viewer may see (never the invite key, control token or ingest secrets). */
export function publicRoom(room: Room) {
  return {
    id: room.id, title: room.title, visibility: room.visibility, status: room.status, sessionId: room.sessionId,
    provider: room.provider, playback: playbackUrl(room), history: room.history, startedAt: room.startedAt, endedAt: room.endedAt,
    scheduledAt: room.scheduledAt, churchId: room.churchId, chatMode: room.chatMode ?? 'open',
  };
}

/** Who may moderate a room: its host, the owner of its church, or an operator. */
export function canModerate(room: Room, user: { id: string; email: string } | null, isAdmin: boolean, churchOwnerId?: string): boolean {
  if (!user) return false;
  return isAdmin || room.hostUserId === user.id || (!!churchOwnerId && churchOwnerId === user.id);
}

/** Chat as a viewer may see it (hidden messages and reporter ids removed). */
export const visibleChat = (room: Room, limit = 200) => (room.chat ?? []).filter(m => !m.hidden).slice(-limit).map(({ reports: _r, ...m }) => m);
