// Demo payments: lets the whole flow run before Stripe/PayPal keys exist.
// Each provider's demo path switches off as soon as that provider is configured,
// so this can't be used to fake payments in production.
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { processingFee, TIP_MAX_CENTS, TIP_MIN_CENTS } from '@/lib/fees';
import { recordSubscriptionPayment, recordTip } from '@/lib/payments/record';
import { getSong, newId } from '@/lib/store';
import { body, cents, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const b = await body<{ kind: string; provider: string; songId: string; amountCents: number; plan: string }>(req);
  const provider = b.provider === 'paypal' ? 'paypal' : 'stripe';
  if ((provider === 'stripe' && stripeEnabled()) || (provider === 'paypal' && paypalEnabled())) {
    return fail('실제 결제가 설정되어 있어 데모 결제를 쓸 수 없습니다.', 403);
  }
  const externalId = newId('demo');

  if (b.kind === 'tip') {
    const amount = cents(b.amountCents);
    const song = b.songId ? getSong(b.songId) : undefined;
    if (!song) return fail('곡을 찾을 수 없습니다.', 404);
    if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail('후원 금액이 올바르지 않습니다.');
    const { entry } = await recordTip({ provider, externalId, songId: song.id, amountCents: amount, settled: false });
    return json({ ok: true, demo: true, creatorCents: entry.creatorCents });
  }
  if (b.kind === 'subscription') {
    if (b.plan !== 'personal' && b.plan !== 'church') return fail('요금제를 선택하세요.');
    const amount = config.prices[b.plan];
    await recordSubscriptionPayment({
      provider, externalId, subscriptionId: externalId, plan: b.plan,
      amountCents: amount, processingCents: processingFee(amount, provider),
    });
    return json({ ok: true, demo: true });
  }
  return fail('알 수 없는 요청입니다.');
}
