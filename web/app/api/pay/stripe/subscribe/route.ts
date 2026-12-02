import { stripeEnabled } from '@/lib/config';
import { createSubscriptionCheckout } from '@/lib/payments/stripe';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  if (!stripeEnabled()) return fail('Stripe가 설정되지 않았습니다.', 503);
  const { plan } = await body<{ plan: string }>(req);
  if (plan !== 'personal' && plan !== 'church') return fail('요금제를 선택하세요.');
  try {
    const session = await createSubscriptionCheckout(plan);
    return json({ url: session.url });
  } catch (e) {
    return fail(e instanceof Error ? e.message : '결제 페이지를 만들지 못했습니다.', 500);
  }
}
