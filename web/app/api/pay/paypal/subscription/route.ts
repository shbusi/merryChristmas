import { subscriptionOwner, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { config, paypalEnabled } from '@/lib/config';
import { getSubscription } from '@/lib/payments/paypal';
import { upsertSubscription } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

// Called after the PayPal subscription popup is approved. Payments themselves are
// recorded from the PAYMENT.SALE.COMPLETED webhook.
export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!paypalEnabled()) return fail(t('err.paypalOff'), 503);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  const { subscriptionId } = await body<{ subscriptionId: string }>(req);
  if (!subscriptionId || !/^I-[A-Z0-9]{6,30}$/.test(subscriptionId)) return fail(t('err.subId'));
  const sub = await getSubscription(subscriptionId);
  const plan = sub.plan_id === config.paypal.planChurch ? 'church' : sub.plan_id === config.paypal.planPersonal ? 'personal' : null;
  if (!plan) return fail(t('err.unknownPlan'), 422);
  if (sub.status !== 'ACTIVE' && sub.status !== 'APPROVED') return fail(t('err.subStatus', { status: sub.status }), 402);
  const owner = subscriptionOwner(user, plan);
  if (!owner) return fail(t('err.church.needed'), 409);
  await upsertSubscription({ provider: 'paypal', externalId: sub.id, plan, status: 'active', ...owner });
  return json({ ok: true, plan });
}
