import { isAdminUser, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { stripeEnabled } from '@/lib/config';
import { connectOnboardingLink } from '@/lib/payments/stripe';
import { getCreator, patchCreator } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

// NOTE: MVP has no login. Before launch, require the signed-in creator to match creatorId.
export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!stripeEnabled()) return fail(t('err.stripeOff'), 503);
  const { creatorId } = await body<{ creatorId: string }>(req);
  const creator = creatorId ? getCreator(creatorId) : undefined;
  if (!creator) return fail(t('err.creatorNotFound'), 404);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  if (creator.ownerId !== user.id && !isAdminUser(user)) return fail(t('err.auth.notYours'), 403);
  const { accountId, url } = await connectOnboardingLink(creator.id, creator.stripeAccountId);
  await patchCreator(creator.id, { stripeAccountId: accountId, payoutMethod: 'stripe' });
  return json({ url });
}
