// Save my comfortable singing range (from the key coach) so new songs open in a key that fits.
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { patchUser } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function PUT(req: Request) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return fail(t('err.auth.required'), 401);
  const b = await body<{ lo: number; hi: number }>(req);
  const lo = Math.round(Number(b.lo)), hi = Math.round(Number(b.hi));
  if (!(lo >= 24 && hi <= 96 && hi - lo >= 4)) return fail(t('err.badRequest'));
  await patchUser(u.id, { range: { lo, hi } });
  return json({ ok: true });
}
