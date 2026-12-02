// Add another-language lyric track to an existing song (same MR, new lyrics).
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { addTrack, getSong, newId } from '@/lib/store';
import { buildTrack, TrackError, type TrackInput } from '@/lib/track-input';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') return fail(t('err.songNotFound'), 404);
  const b = await body<TrackInput & { by: string }>(req);
  const by = String(b.by ?? '').trim() || user.name;
  if ((song.tracks ?? []).length >= 40) return fail(t('err.track.tooMany'));
  try {
    const track = buildTrack(b, song, { id: newId('tr'), by });
    await addTrack(song.id, track);
    return json({ id: track.id }, 201);
  } catch (e) {
    if (e instanceof TrackError) return fail(t(`err.${e.code}`, e.vars));
    throw e;
  }
}
