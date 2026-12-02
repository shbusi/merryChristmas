import { i18nForRequest } from '@/lib/i18n/server';
import { canWatch, publicRoom } from '@/lib/live/rooms';
import { getRoom } from '@/lib/store';
import { fail, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const room = getRoom((await params).id);
  if (!room) return fail(t('err.room.notFound'), 404);
  if (!canWatch(room, new URL(req.url).searchParams.get('k'))) return fail(t('err.room.invite'), 403);
  return json(publicRoom(room));
}
