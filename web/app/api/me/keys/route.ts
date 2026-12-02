// Remember my key for a song (subscriber benefit).
import { hasPlus, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { getSong, setUserKey } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function PUT(req: Request) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return fail(t('err.auth.required'), 401);
  if (!hasPlus(u)) return fail(t('err.plus.required'), 402);
  const b = await body<{ songId: string; key: number | null }>(req);
  const song = getSong(String(b.songId ?? ''));
  if (!song) return fail(t('err.songNotFound'), 404);
  if (b.key !== null && !song.keys.includes(Number(b.key))) return fail(t('err.badRequest'));
  await setUserKey(u.id, song.id, b.key === null ? null : Number(b.key));
  return json({ ok: true });
}
