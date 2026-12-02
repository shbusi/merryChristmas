// Log a practice session: time sung and (with the mic on) pitch accuracy.
import { userFromRequest } from '@/lib/auth';
import { validDay } from '@/lib/practice';
import { addPractice, getSong } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const u = userFromRequest(req);
  if (!u) return fail('unauthorized', 401);
  const b = await body<{ songId: string; seconds: number; score: number | null; day: string }>(req);
  const song = getSong(String(b.songId ?? ''));
  const day = validDay(b.day);
  const seconds = Math.round(Number(b.seconds));
  if (!song || !day || !(seconds >= 10)) return fail('bad request');
  const score = typeof b.score === 'number' && b.score >= 0 && b.score <= 1 ? b.score : null;
  // a single report can't claim more than a few passes through the song
  await addPractice(u.id, day, song.id, Math.min(seconds, Math.max(60, Math.ceil(song.durationSec * 3))), score);
  return json({ ok: true });
}
