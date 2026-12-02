import { getSong, recordPlay } from '@/lib/store';
import { fail, json } from '@/lib/http';

// Counted by the player once per playback after 30s or at the end. Royalties are
// split by these counts, so production needs per-user dedupe and bot filtering.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') return fail('곡을 찾을 수 없습니다.', 404);
  return json({ plays: await recordPlay(song.id) });
}
