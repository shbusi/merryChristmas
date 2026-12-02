// Map a moment of the broadcast (wall-clock ms, server time) to what the leader was doing then.
// Viewers watch the video several seconds late, and replays much later, so lyrics follow the
// state *at the time the frame was captured*, not the latest state. Self-contained.
import { positionAt, type LiveState } from './timeline.ts';

/** Last state published at or before `wallMs` (history sorted by `at`). */
export function stateAt(history: LiveState[], wallMs: number): LiveState | null {
  let lo = 0, hi = history.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (history[m].at <= wallMs) { ans = m; lo = m + 1 } else hi = m - 1 }
  return ans >= 0 ? history[ans] : null;
}

/** Song and position shown in the frame captured at `wallMs`. */
export function songAt(history: LiveState[], wallMs: number): { state: LiveState; position: number } | null {
  const s = stateAt(history, wallMs);
  return s ? { state: s, position: positionAt(s, wallMs) } : null;
}

/** Insert keeping `at` order (SSE can deliver slightly out of order). */
export function addState(history: LiveState[], s: LiveState, cap = 6000): LiveState[] {
  if (history.length && history[history.length - 1].rev === s.rev) return history;
  const out = history.length && history[history.length - 1].at > s.at ? [...history, s].sort((a, b) => a.at - b.at) : [...history, s];
  return out.length > cap ? out.slice(out.length - cap) : out;
}

/** Song chapters for replays: when each song started being shown. */
export function chapters(history: LiveState[]): { songId: string; at: number }[] {
  const out: { songId: string; at: number }[] = [];
  for (const s of history) if (s.songId && out[out.length - 1]?.songId !== s.songId) out.push({ songId: s.songId, at: s.at });
  return out;
}
