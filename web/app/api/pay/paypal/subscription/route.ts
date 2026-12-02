import { config, paypalEnabled } from '@/lib/config';
import { getSubscription } from '@/lib/payments/paypal';
import { upsertSubscription } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

// Called after the PayPal subscription popup is approved. Payments themselves are
// recorded from the PAYMENT.SALE.COMPLETED webhook.
export async function POST(req: Request) {
  if (!paypalEnabled()) return fail('PayPal이 설정되지 않았습니다.', 503);
  const { subscriptionId } = await body<{ subscriptionId: string }>(req);
  if (!subscriptionId || !/^I-[A-Z0-9]{6,30}$/.test(subscriptionId)) return fail('구독 번호가 올바르지 않습니다.');
  const sub = await getSubscription(subscriptionId);
  const plan = sub.plan_id === config.paypal.planChurch ? 'church' : sub.plan_id === config.paypal.planPersonal ? 'personal' : null;
  if (!plan) return fail('알 수 없는 요금제입니다.', 422);
  if (sub.status !== 'ACTIVE' && sub.status !== 'APPROVED') return fail(`구독 상태: ${sub.status}`, 402);
  await upsertSubscription({ provider: 'paypal', externalId: sub.id, plan, status: 'active' });
  return json({ ok: true, plan });
}
