import { getSong } from '@/lib/store';
import { fail, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const song = getSong((await params).id);
  if (!song) return fail('곡을 찾을 수 없습니다.', 404);
  return json({ id: song.id, title: song.title, status: song.status, error: song.error, keys: song.keys });
}
