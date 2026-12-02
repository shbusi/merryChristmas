// Shared by "open a room now" and "schedule a room": validation and provider setup.
import crypto from 'node:crypto';
import { cfStreamEnabled, createLiveInput } from './cloudflare';
import { createRoom, newId, type Room, type User } from '../store';

export function roomFields(b: { title?: unknown; visibility?: unknown }) {
  const title = String(b.title ?? '').trim().slice(0, 100);
  const visibility: Room['visibility'] = b.visibility === 'invite' ? 'invite' : 'public';
  return { title, visibility };
}

/** Cloudflare Stream input when configured; throws on provider failure. */
export async function providerFor(title: string, id: string): Promise<Pick<Room, 'provider' | 'cf'>> {
  if (!cfStreamEnabled()) return { provider: 'local' };
  return { provider: 'cloudflare', cf: await createLiveInput(`${title} (${id})`) };
}

export async function newRoom(user: User, f: { title: string; visibility: Room['visibility']; sessionId: string; scheduledAt?: string; provider: Pick<Room, 'provider' | 'cf'>; id?: string }) {
  return createRoom({
    id: f.id ?? newId('rm'), title: f.title, visibility: f.visibility, hostUserId: user.id, churchId: user.churchId,
    inviteKey: f.visibility === 'invite' ? crypto.randomBytes(9).toString('base64url') : undefined,
    sessionId: f.sessionId, scheduledAt: f.scheduledAt, status: 'ready', ...f.provider, history: [], chatMode: 'open',
    createdAt: new Date().toISOString(),
  });
}
