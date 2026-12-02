// Short-lived HMAC tokens the app issues and the relay verifies (shared RELAY_SECRET).
// Self-contained so the relay can import it directly.
import crypto from 'node:crypto';

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (payload: string, secret: string) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

export function issueRelayToken(secret: string, ttlSec = 600, now = Date.now()): string {
  const payload = b64(JSON.stringify({ exp: now + ttlSec * 1000, n: crypto.randomBytes(6).toString('hex') }));
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyRelayToken(token: string, secret: string, now = Date.now()): boolean {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const want = Buffer.from(sign(payload, secret)), got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > now } catch { return false }
}
