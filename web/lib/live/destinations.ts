// RTMP destinations for the relay. Self-contained: imported by the relay (node --experimental-strip-types)
// and by the browser UI (labels only — stream keys never leave the user's browser except to the relay).

export type Platform = 'youtube' | 'facebook' | 'twitch' | 'custom';
export type Destination = { platform: Platform; key: string; url?: string };

// Labels and help text live in the UI catalogs under live.platform.<id>.*
export const PLATFORMS: Record<Platform, { ingest?: string }> = {
  youtube: { ingest: 'rtmp://a.rtmp.youtube.com/live2' },
  facebook: { ingest: 'rtmps://live-api-s.facebook.com:443/rtmp' },
  twitch: { ingest: 'rtmp://live.twitch.tv/app' },
  custom: {},
};

/** Errors carry a catalog code (err.<code>) so the browser can show them in the reader's language. */
export class RelayError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code }
}

const KEY_RE = /^[A-Za-z0-9_\-?=&.]{4,200}$/;

/** Build the full ingest URL, rejecting anything that isn't a plain RTMP(S) target. */
export function ingestUrl(d: Destination, allowCustom: boolean): string {
  if (!KEY_RE.test(d.key)) throw new RelayError('relay.badKey');
  if (d.platform === 'custom') {
    if (!allowCustom) throw new RelayError('relay.customOff');
    let u: URL;
    try { u = new URL(d.url ?? '') } catch { throw new RelayError('relay.badUrl') }
    if (u.protocol !== 'rtmp:' && u.protocol !== 'rtmps:') throw new RelayError('relay.badScheme');
    if (isPrivateHost(u.hostname)) throw new RelayError('relay.private');
    // URL.origin is "null" for rtmp:, so rebuild it; credentials/query/hash are dropped on purpose.
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/$/, '')}/${d.key}`;
  }
  const p = PLATFORMS[d.platform];
  if (!p?.ingest) throw new RelayError('relay.unknownPlatform');
  return `${p.ingest}/${d.key}`;
}

/** Block loopback / private / link-local literals so the relay can't be aimed at internal services. */
export function isPrivateHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  return h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80');
}

/** Hide stream keys in anything that might be logged or shown. */
export const maskKey = (url: string) => url.replace(/\/([^/]{4})[^/]*$/, '/$1••••');
