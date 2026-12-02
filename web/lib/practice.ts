// Practice records → streak, monthly minutes, per-song accuracy (pure, tested).
export type PracticeRecord = { userId: string; day: string; songId: string; seconds: number; scoreSum: number; scoreN: number; best: number };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) };

/** The client reports its local calendar day; accept only a real date within a day of the server's. */
export function validDay(day: unknown, now = new Date()): string | null {
  if (typeof day !== 'string' || !DAY.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) return null;
  const today = now.toISOString().slice(0, 10);
  return day === today || day === addDays(today, -1) || day === addDays(today, 1) ? day : null;
}

/** Consecutive days ending today (or yesterday, so a streak isn't "lost" before today's practice). */
export function streak(days: Iterable<string>, today: string): number {
  const set = new Set(days);
  let d = set.has(today) ? today : addDays(today, -1), n = 0;
  while (set.has(d)) { n++; d = addDays(d, -1) }
  return n;
}

export type PracticeSummary = {
  streak: number; days: number; thisMonthSec: number; lastMonthSec: number;
  last14: { day: string; seconds: number }[];
  songs: { songId: string; seconds: number; avg: number | null; best: number | null; recent: number | null; earlier: number | null }[];
};

export function summarize(rows: PracticeRecord[], today: string): PracticeSummary {
  const month = today.slice(0, 7);
  const prev = addDays(`${month}-01`, -1).slice(0, 7);
  const byDay = new Map<string, number>();
  for (const r of rows) byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.seconds);
  const sum = (m: string) => rows.filter(r => r.day.startsWith(m)).reduce((a, r) => a + r.seconds, 0);
  const last14 = Array.from({ length: 14 }, (_, i) => { const day = addDays(today, i - 13); return { day, seconds: byDay.get(day) ?? 0 } });
  const cut = addDays(today, -14); // "recent" = last two weeks, to show improvement against before
  const songs = [...new Set(rows.map(r => r.songId))].map(songId => {
    const rs = rows.filter(r => r.songId === songId);
    const avgOf = (xs: PracticeRecord[]) => { const n = xs.reduce((a, r) => a + r.scoreN, 0); return n ? xs.reduce((a, r) => a + r.scoreSum, 0) / n : null };
    const scored = rs.filter(r => r.scoreN > 0);
    return {
      songId, seconds: rs.reduce((a, r) => a + r.seconds, 0), avg: avgOf(rs),
      best: scored.length ? Math.max(...scored.map(r => r.best)) : null,
      recent: avgOf(rs.filter(r => r.day > cut)), earlier: avgOf(rs.filter(r => r.day <= cut)),
    };
  }).sort((a, b) => b.seconds - a.seconds);
  return { streak: streak(byDay.keys(), today), days: byDay.size, thisMonthSec: sum(month), lastMonthSec: sum(prev), last14, songs };
}

/** Sanitise a setlist coming from the client. */
export function cleanItems(raw: unknown, songExists: (id: string) => { keys: number[] } | null | undefined, max = 30): { songId: string; key: number; note?: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { songId: string; key: number; note?: string }[] = [];
  for (const it of raw.slice(0, max)) {
    const song = songExists(String(it?.songId ?? ''));
    if (!song) continue;
    const k = Math.round(Number(it?.key));
    const key = Number.isFinite(k) && song.keys.includes(k) ? k : 0;
    const note = String(it?.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    out.push({ songId: String(it.songId), key, ...(note ? { note } : {}) });
  }
  return out;
}
