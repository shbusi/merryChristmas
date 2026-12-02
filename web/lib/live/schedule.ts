// Pure scheduling rules (tested).
/** Scheduled time must be a real date, not in the past (5 min grace), within a year. */
export function parseSchedule(raw: unknown, now = Date.now()): string | null {
  const t = Date.parse(String(raw ?? ''));
  if (!Number.isFinite(t) || t < now - 5 * 60_000 || t > now + 366 * 86400_000) return null;
  return new Date(t).toISOString();
}
