// One-time support of any amount to Gido Room (card).
import { i18nForRequest } from '@/lib/i18n/server';
import { TIP_MAX_CENTS, TIP_MIN_CENTS } from '@/lib/fees';
import { stripeEnabled } from '@/lib/config';
import { createGiftCheckout } from '@/lib/payments/stripe';
import { body, cents, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!stripeEnabled()) return fail(t('err.stripeOff'), 503);
  const b = await body<{ amountCents: number }>(req);
  const amount = cents(b.amountCents);
  if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail(t('err.tipAmount'));
  const session = await createGiftCheckout(amount);
  return json({ url: session.url });
}
