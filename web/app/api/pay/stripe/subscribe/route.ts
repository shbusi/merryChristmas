import { subscriptionOwner, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { stripeEnabled } from '@/lib/config';
import { createSubscriptionCheckout } from '@/lib/payments/stripe';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!stripeEnabled()) return fail(t('err.stripeOff'), 503);
  const { plan } = await body<{ plan: string }>(req);
  if (plan !== 'personal' && plan !== 'church') return fail(t('err.pickPlan'));
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  const owner = subscriptionOwner(user, plan);
  if (!owner) return fail(t('err.church.needed'), 409);
  try {
    const session = await createSubscriptionCheckout(plan, owner, user.email);
    return json({ url: session.url });
  } catch (e) {
    return fail(e instanceof Error ? e.message : t('err.checkoutFail'), 500);
  }
}
