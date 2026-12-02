// Passwordless sign-in: a one-time link by email (15 min, single use), then a server-side
// session in an HttpOnly cookie. Tokens and session ids are random; only hashes of login
// tokens are stored, so a database leak can't be replayed into a sign-in.
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { config } from './config';
import { safeNext } from './auth-rules';
export { EMAIL_RE, safeNext } from './auth-rules';
import {
  consumeLoginToken, createAuthSession, deleteAuthSession, getAuthSession, getChurch, getUser,
  recentLoginTokens, saveLoginToken, upsertUserByEmail, activeSubscriptionsFor, type User,
} from './store';

export const SESSION_COOKIE = 'cy_session';
const SESSION_DAYS = 30;
const LINK_MINUTES = 15;
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');


export async function issueLoginLink(email: string, name: string | undefined, next: string): Promise<{ url: string } | { error: 'rate' }> {
  const e = email.toLowerCase();
  if (recentLoginTokens(e, Date.now() - 10 * 60_000) >= 5) return { error: 'rate' }; // slow down link spam
  const token = crypto.randomBytes(32).toString('base64url');
  await saveLoginToken({ hash: sha(token), email: e, name, next: safeNext(next), expiresAt: Date.now() + LINK_MINUTES * 60_000 });
  return { url: `${config.appUrl}/auth/verify?token=${token}` };
}

/** Redeem a link: creates the user on first sign-in, returns the session id to set as a cookie. */
export async function redeemLoginLink(token: string): Promise<{ sessionId: string; next: string; user: User } | null> {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const t = await consumeLoginToken(sha(token));
  if (!t) return null;
  const user = await upsertUserByEmail(t.email, t.name);
  const sessionId = crypto.randomBytes(32).toString('base64url');
  await createAuthSession({ id: sha(sessionId), userId: user.id, expiresAt: Date.now() + SESSION_DAYS * 86400_000, createdAt: new Date().toISOString() });
  return { sessionId, next: t.next ?? '/account', user };
}

export const sessionCookieOptions = {
  httpOnly: true, sameSite: 'lax' as const, path: '/',
  secure: config.appUrl.startsWith('https://'), maxAge: SESSION_DAYS * 86400,
};

function userFromSessionId(raw: string | undefined | null): User | null {
  if (!raw) return null;
  const s = getAuthSession(sha(raw));
  return s ? getUser(s.userId) ?? null : null;
}

/** Current user in server components. */
export async function currentUser(): Promise<User | null> {
  return userFromSessionId((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Current user in route handlers. */
export function userFromRequest(req: Request): User | null {
  const raw = /(?:^|;\s*)cy_session=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  return userFromSessionId(raw ? decodeURIComponent(raw) : null);
}

export async function signOut(raw: string | undefined) {
  if (raw) await deleteAuthSession(sha(raw));
}

// ---- roles & plans ----
const adminEmails = () => (process.env.ADMIN_EMAILS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
export const isAdminUser = (u: User | null) => !!u && adminEmails().includes(u.email);
export const demoMode = () => process.env.NODE_ENV !== 'production' || process.env.DEMO_MODE === '1';

/** Church plan is what unlocks hosting rooms on our platform and relayed streaming. */
export function hasChurchPlan(u: User | null): boolean {
  if (!u?.churchId || !getChurch(u.churchId)) return false;
  return activeSubscriptionsFor('church', u.churchId).some(s => s.plan === 'church');
}
export const canHost = (u: User | null) => !!u && !u.banned && (hasChurchPlan(u) || demoMode());

/** Subscriber benefits (my keys, practice records): a personal plan, or membership of a church on the Church plan. */
export const hasPlus = (u: User | null) => !!u && (demoMode() || hasChurchPlan(u) || activeSubscriptionsFor('user', u.id).length > 0);
/** Church tools (worship orders): the church must be on the Church plan. */
export const hasChurchTools = (u: User | null) => !!u && !!u.churchId && (demoMode() || hasChurchPlan(u));

/** Who a new subscription belongs to: church plans → my church, personal → me. null = need a church first. */
export function subscriptionOwner(u: User, plan: 'personal' | 'church'): { ownerType: 'user' | 'church'; ownerId: string } | null {
  if (plan === 'personal') return { ownerType: 'user', ownerId: u.id };
  return u.churchId ? { ownerType: 'church', ownerId: u.churchId } : null;
}
