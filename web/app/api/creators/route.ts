import { isAdminUser, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { getCreator, patchCreator } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Set PayPal payout email. NOTE: MVP has no login; before launch, require the
// signed-in creator to own creatorId, and confirm the email (PayPal sends to it).
export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const b = await body<{ creatorId: string; paypalEmail: string }>(req);
  const creator = b.creatorId ? getCreator(b.creatorId) : undefined;
  if (!creator) return fail(t('err.creatorNotFound'), 404);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  if (creator.ownerId !== user.id && !isAdminUser(user)) return fail(t('err.auth.notYours'), 403);
  const email = String(b.paypalEmail ?? '').trim();
  if (!EMAIL.test(email)) return fail(t('err.paypalEmail'));
  await patchCreator(creator.id, { payoutMethod: 'paypal', paypalEmail: email });
  return json({ ok: true });
}
