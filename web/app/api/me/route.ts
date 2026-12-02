// Update my profile name.
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { patchCreator, patchUser } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return fail(t('err.auth.required'), 401);
  const { name } = await body<{ name: string }>(req);
  const n = String(name ?? '').trim().slice(0, 60);
  if (!n) return fail(t('err.auth.name'));
  await patchUser(u.id, { name: n });
  if (u.creatorId) await patchCreator(u.creatorId, { name: n });
  return json({ ok: true });
}
