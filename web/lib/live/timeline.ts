// Shared playback state for live sessions (controller → OBS overlay / projector).
// Self-contained so tests and the relay can import it directly.

export type LiveState = {
  songId: string | null;
  key: number;
  guide: boolean;
  playing: boolean;
  position: number; // audible song position (s) at server time `at`
  track: string;    // which lyrics are sung ('original' or a track id)
  sub: string | null; // language shown under each line
  pron: boolean;    // show pronunciation
  rate: number;     // practice tempo (1, 0.9, 0.8): song seconds advance this much per real second
  part: string | null; // focused harmony part
  at: number;       // server epoch ms
  rev: number;      // increases with every update; stale updates are dropped
};

export const IDLE: LiveState = { songId: null, key: 0, guide: true, playing: false, position: 0, track: 'original', sub: null, pron: false, rate: 1, part: null, at: 0, rev: 0 };

/** Song position at a given server time. */
export function positionAt(s: LiveState, serverNowMs: number): number {
  if (!s.playing) return s.position;
  return s.position + (Math.max(0, serverNowMs - s.at) / 1000) * (s.rate || 1);
}

/**
 * NTP-style offset from round-trip samples: offset = serverTime - (sent + rtt/2).
 * Uses the sample with the smallest round trip (least queuing noise).
 */
export function clockOffset(samples: { sent: number; received: number; server: number }[]): number {
  if (!samples.length) return 0;
  const best = samples.reduce((a, b) => (b.received - b.sent < a.received - a.sent ? b : a));
  return best.server - (best.sent + (best.received - best.sent) / 2);
}

/** Should a follower re-seek? Small drift is left alone to avoid audible jumps. */
export const needsResync = (local: number, target: number, toleranceS = 0.08) => Math.abs(local - target) > toleranceS;
