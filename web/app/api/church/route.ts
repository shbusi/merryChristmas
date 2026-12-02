// Create my church (I become its owner).
import crypto from 'node:crypto';
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { createChurch, newId } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return fail(t('err.auth.required'), 401);
  if (u.churchId) return fail(t('err.church.already'), 409);
  const name = String((await body<{ name: string }>(req)).name ?? '').trim().slice(0, 80);
  if (!name) return fail(t('err.church.name'));
  const c = await createChurch({ id: newId('ch'), name, ownerId: u.id, inviteCode: crypto.randomBytes(6).toString('base64url'), memberIds: [u.id], createdAt: new Date().toISOString() });
  return json({ id: c.id, inviteCode: c.inviteCode }, 201);
}
