// Issue a short-lived token for the RTMP relay (relay/server.ts verifies it with RELAY_SECRET).
// NOTE: gate this behind login before launch — the relay spends server CPU and bandwidth.
import { issueRelayToken } from '@/lib/live/token';
import { fail, json } from '@/lib/http';

export async function POST() {
  const url = process.env.RELAY_URL;
  if (!url) return fail('송출 중계 서버가 설정되지 않았습니다 (RELAY_URL).', 503);
  const secret = process.env.RELAY_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== '1') return fail('RELAY_SECRET이 설정되지 않았습니다.', 503);
    return json({ url, token: 'dev' });
  }
  return json({ url, token: issueRelayToken(secret) });
}
