// Related links on a song (sheet music, books, albums): the song's creator or an operator manages them.
import crypto from 'node:crypto';
import { isAdminUser, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { MAX_LINKS, checkLink } from '@/lib/links';
import { getCreator, getSong, patchSong } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

function guard(req: Request, id: string) {
  const { t } = i18nForRequest(req);
  const song = getSong(id);
  if (!song) return { err: fail(t('err.songNotFound'), 404) };
  const user = userFromRequest(req);
  if (!user) return { err: fail(t('err.auth.required'), 401) };
  const admin = isAdminUser(user);
  if (!admin && getCreator(song.creatorId)?.ownerId !== user.id) return { err: fail(t('err.auth.notYours'), 403) };
  return { song, admin, t };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = guard(req, (await params).id);
  if (g.err) return g.err;
  const { song, admin, t } = g;
  if ((song.links?.length ?? 0) >= MAX_LINKS) return fail(t('err.link.max', { n: MAX_LINKS }));
  const b = await body<Record<string, unknown>>(req);
  const c = checkLink({ ...b, sponsored: admin && b.sponsored === true }); // only operators mark paid placements
  if (!c.ok) return fail(t(`err.link.${c.code}`));
  const link = { id: crypto.randomBytes(5).toString('hex'), ...c.link };
  await patchSong(song.id, { links: [...(song.links ?? []), link] });
  return json(link, 201);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = guard(req, (await params).id);
  if (g.err) return g.err;
  const linkId = new URL(req.url).searchParams.get('link');
  await patchSong(g.song.id, { links: (g.song.links ?? []).filter(l => l.id !== linkId) });
  return json({ ok: true });
}
