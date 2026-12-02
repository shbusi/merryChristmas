// Join a church with its invite code (from the owner's account page).
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { findChurchByInvite, joinChurch } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return fail(t('err.auth.required'), 401);
  const code = String((await body<{ code: string }>(req)).code ?? '').trim();
  const c = code ? findChurchByInvite(code) : undefined;
  if (!c) return fail(t('err.church.code'), 404);
  await joinChurch(c.id, u.id);
  return json({ id: c.id, name: c.name });
}
