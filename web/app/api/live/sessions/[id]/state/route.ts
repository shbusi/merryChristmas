import { canControl, publish } from '@/lib/live/hub';
import { isLocale } from '@/lib/i18n/locales';
import { i18nForRequest } from '@/lib/i18n/server';
import { appendRoomHistory, getSong } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

type In = { songId: string | null; key: number; guide: boolean; playing: boolean; position: number; track: string; sub: string | null; pron: boolean; rate: number; part: string | null; at: number };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = i18nForRequest(req);
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!canControl(id, token)) return fail(t('err.live.forbidden'), 403);
  const b = await body<In>(req);
  if (b.songId != null && !getSong(String(b.songId))) return fail(t('err.songNotFound'), 404);
  const key = Number(b.key), position = Number(b.position);
  if (!Number.isInteger(key) || key < -6 || key > 6 || !Number.isFinite(position) || position < 0) return fail(t('err.live.badState'));
  const s = publish(id, {
    songId: b.songId == null ? null : String(b.songId), key, guide: !!b.guide, playing: !!b.playing, position,
    track: typeof b.track === 'string' && /^[\w-]{1,40}$/.test(b.track) ? b.track : 'original',
    sub: isLocale(b.sub) ? b.sub : null, pron: !!b.pron,
    rate: [1, 0.9, 0.8].includes(Number(b.rate)) ? Number(b.rate) : 1,
    part: typeof b.part === 'string' && /^(alto|tenor|bass)$/.test(b.part) ? b.part : null,
    at: typeof b.at === 'number' ? b.at : undefined,
  });
  if (!s) return fail(t('err.live.noSession'), 404);
  await appendRoomHistory(id, s); // late viewers and replays follow what was on screen at the time
  return json(s);
}
