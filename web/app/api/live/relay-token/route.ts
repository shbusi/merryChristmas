// Issue a short-lived token for the RTMP relay (relay/server.ts verifies it with RELAY_SECRET).
// NOTE: gate this behind login before launch — the relay spends server CPU and bandwidth.
import { i18nForRequest } from '@/lib/i18n/server';
import { issueRelayToken } from '@/lib/live/token';
import { fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const url = process.env.RELAY_URL;
  if (!url) return fail(t('err.relay.noUrl'), 503);
  const secret = process.env.RELAY_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== '1') return fail(t('err.relay.noSecret'), 503);
    return json({ url, token: 'dev' });
  }
  return json({ url, token: issueRelayToken(secret) });
}
