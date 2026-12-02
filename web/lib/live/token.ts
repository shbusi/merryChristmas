// Short-lived HMAC tokens the app issues and the relay verifies (shared RELAY_SECRET).
// Self-contained so the relay can import it directly.
import crypto from 'node:crypto';

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (payload: string, secret: string) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

export type RelayClaims = { exp: number; n: string; room?: string };

/** `room` binds the token to one Chanyang Room live room (the relay may only write that room's stream). */
export function issueRelayToken(secret: string, ttlSec = 600, now = Date.now(), room?: string): string {
  const payload = b64(JSON.stringify({ exp: now + ttlSec * 1000, n: crypto.randomBytes(6).toString('hex'), ...(room ? { room } : {}) }));
  return `${payload}.${sign(payload, secret)}`;
}

export function readRelayToken(token: string, secret: string, now = Date.now()): RelayClaims | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const want = Buffer.from(sign(payload, secret)), got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try { const c = JSON.parse(Buffer.from(payload, 'base64url').toString()) as RelayClaims; return c.exp > now ? c : null } catch { return null }
}

export const verifyRelayToken = (token: string, secret: string, now = Date.now()) => readRelayToken(token, secret, now) !== null;
