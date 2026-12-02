import { i18nForRequest } from '@/lib/i18n/server';
import { getSong, recordPlay } from '@/lib/store';
import { fail, json } from '@/lib/http';

// Counted by the player once per playback after 30s or at the end. Royalties are
// split by these counts, so production needs per-user dedupe and bot filtering.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(_req);
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') return fail(t('err.songNotFound'), 404);
  return json({ plays: await recordPlay(song.id) });
}
