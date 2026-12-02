// RTMP destinations for the relay. Self-contained: imported by the relay (node --experimental-strip-types)
// and by the browser UI (labels only — stream keys never leave the user's browser except to the relay).

export type Platform = 'youtube' | 'facebook' | 'twitch' | 'custom';
export type Destination = { platform: Platform; key: string; url?: string };

export const PLATFORMS: Record<Platform, { label: string; ingest?: string; help: string }> = {
  youtube: { label: 'YouTube Live', ingest: 'rtmp://a.rtmp.youtube.com/live2', help: 'YouTube Studio → 라이브 스트리밍 → 스트림 키' },
  facebook: { label: 'Facebook Live', ingest: 'rtmps://live-api-s.facebook.com:443/rtmp', help: 'Facebook 라이브 방송 → 스트리밍 소프트웨어 사용 → 스트림 키' },
  twitch: { label: 'Twitch', ingest: 'rtmp://live.twitch.tv/app', help: 'Twitch 크리에이터 대시보드 → 설정 → 방송 → 기본 스트림 키' },
  custom: { label: '기타 RTMP (교회 송출 서버, Vimeo, 네이버 등)', help: '서버 URL과 스트림 키를 입력하세요' },
};

const KEY_RE = /^[A-Za-z0-9_\-?=&.]{4,200}$/;

/** Build the full ingest URL, rejecting anything that isn't a plain RTMP(S) target. */
export function ingestUrl(d: Destination, allowCustom: boolean): string {
  if (!KEY_RE.test(d.key)) throw new Error(`${PLATFORMS[d.platform]?.label ?? d.platform}: 스트림 키 형식이 올바르지 않습니다.`);
  if (d.platform === 'custom') {
    if (!allowCustom) throw new Error('이 서버에서는 기타 RTMP 송출이 꺼져 있습니다.');
    let u: URL;
    try { u = new URL(d.url ?? '') } catch { throw new Error('RTMP 서버 URL이 올바르지 않습니다.') }
    if (u.protocol !== 'rtmp:' && u.protocol !== 'rtmps:') throw new Error('RTMP 서버 URL은 rtmp:// 또는 rtmps://로 시작해야 합니다.');
    if (isPrivateHost(u.hostname)) throw new Error('내부 네트워크 주소로는 송출할 수 없습니다.');
    // URL.origin is "null" for rtmp:, so rebuild it; credentials/query/hash are dropped on purpose.
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/$/, '')}/${d.key}`;
  }
  const p = PLATFORMS[d.platform];
  if (!p?.ingest) throw new Error('알 수 없는 플랫폼입니다.');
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
