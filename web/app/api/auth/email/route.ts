// Request a sign-in link. Always answers the same way whether or not the address has an
// account (no account enumeration). In demo mode without email set up, the link is returned
// so the flow can be tried.
import { EMAIL_RE, demoMode, issueLoginLink } from '@/lib/auth';
import { emailEnabled, sendSignInEmail } from '@/lib/email';
import { i18nForRequest } from '@/lib/i18n/server';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t, locale } = i18nForRequest(req);
  const b = await body<{ email: string; name: string; next: string; adult: boolean }>(req);
  const email = String(b.email ?? '').trim();
  if (!EMAIL_RE.test(email)) return fail(t('err.auth.email'));
  if (b.adult !== true) return fail(t('err.auth.age'));
  const r = await issueLoginLink(email, String(b.name ?? '').trim().slice(0, 60) || undefined, String(b.next ?? ''));
  if ('error' in r) return fail(t('err.auth.rate'), 429);
  if (emailEnabled()) {
    try { await sendSignInEmail(email, r.url, locale) } catch { return fail(t('err.auth.send'), 502) }
    return json({ sent: true });
  }
  if (!demoMode()) return fail(t('err.auth.noEmail'), 503);
  return json({ sent: false, devLink: r.url });
}
