import { getSong } from '@/lib/store';
import { fail, json } from '@/lib/http';
import { i18nForRequest } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const song = getSong((await params).id);
  if (!song) return fail(i18nForRequest(req).t('err.songNotFound'), 404);
  const base = { id: song.id, title: song.title, status: song.status, error: song.error, keys: song.keys };
  if (new URL(req.url).searchParams.get('full') !== '1' || song.status !== 'ready') return json(base);
  return json({ ...base, creatorName: song.creatorName, hasGuide: song.hasGuide, durationSec: song.durationSec, lyrics: song.lyrics, lang: song.lang, titles: song.titles ?? {}, tracks: song.tracks ?? [], parts: song.parts ?? {} });
}
