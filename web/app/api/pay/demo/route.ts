// Demo payments: lets the whole flow run before Stripe/PayPal keys exist.
// Each provider's demo path switches off as soon as that provider is configured,
// so this can't be used to fake payments in production.
import { subscriptionOwner, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { processingFee, TIP_MAX_CENTS, TIP_MIN_CENTS } from '@/lib/fees';
import { recordGift, recordSubscriptionPayment, recordTip } from '@/lib/payments/record';
import { getSong, newId } from '@/lib/store';
import { body, cents, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const b = await body<{ kind: string; provider: string; songId: string; amountCents: number; plan: string }>(req);
  const provider = b.provider === 'paypal' ? 'paypal' : 'stripe';
  if ((provider === 'stripe' && stripeEnabled()) || (provider === 'paypal' && paypalEnabled())) {
    return fail(t('err.demoBlocked'), 403);
  }
  const externalId = newId('demo');

  if (b.kind === 'tip') {
    const amount = cents(b.amountCents);
    const song = b.songId ? getSong(b.songId) : undefined;
    if (!song) return fail(t('err.songNotFound'), 404);
    if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail(t('err.tipAmount'));
    const { entry } = await recordTip({ provider, externalId, songId: song.id, amountCents: amount, settled: false });
    return json({ ok: true, demo: true, creatorCents: entry.creatorCents });
  }
  if (b.kind === 'gift') {
    const amount = cents(b.amountCents);
    if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail(t('err.tipAmount'));
    await recordGift({ provider, externalId, amountCents: amount });
    return json({ ok: true, demo: true });
  }
  if (b.kind === 'subscription') {
    if (b.plan !== 'personal' && b.plan !== 'church') return fail(t('err.pickPlan'));
    const user = userFromRequest(req);
    if (!user) return fail(t('err.auth.required'), 401);
    const owner = subscriptionOwner(user, b.plan);
    if (!owner) return fail(t('err.church.needed'), 409);
    const amount = config.prices[b.plan];
    await recordSubscriptionPayment({
      provider, externalId, subscriptionId: externalId, plan: b.plan,
      amountCents: amount, processingCents: processingFee(amount, provider), owner,
    });
    return json({ ok: true, demo: true });
  }
  return fail(t('err.badRequest'));
}
