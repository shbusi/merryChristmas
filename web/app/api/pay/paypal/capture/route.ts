import { i18nForRequest } from '@/lib/i18n/server';
import { paypalEnabled } from '@/lib/config';
import { captureOrder, toCents } from '@/lib/payments/paypal';
import { recordGift, recordTip } from '@/lib/payments/record';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!paypalEnabled()) return fail(t('err.paypalOff'), 503);
  const { orderId } = await body<{ orderId: string }>(req);
  if (!orderId || !/^[A-Z0-9]{8,32}$/.test(orderId)) return fail(t('err.orderId'));
  const order = await captureOrder(orderId);
  const unit = order.purchase_units?.[0];
  const cap = unit?.payments?.captures?.[0];
  if (order.status !== 'COMPLETED' || cap?.status !== 'COMPLETED') return fail(t('err.notPaid'), 402);
  // Song comes from custom_id we set server-side when creating the order.
  const [kind, songId] = (cap.custom_id ?? unit.custom_id ?? '').split(':');
  const fee = cap.seller_receivable_breakdown?.paypal_fee ? toCents(cap.seller_receivable_breakdown.paypal_fee.value) : undefined;
  if (kind === 'gift') {
    await recordGift({ provider: 'paypal', externalId: cap.id, amountCents: toCents(cap.amount.value), actualProcessingCents: fee });
    return json({ ok: true });
  }
  if (kind !== 'tip' || !songId) return fail(t('err.tipInfo'), 422);
  const { entry } = await recordTip({
    provider: 'paypal', externalId: cap.id, songId,
    amountCents: toCents(cap.amount.value),
    actualProcessingCents: fee,
    settled: false, // lands in the platform PayPal balance; paid out in the monthly run
  });
  return json({ ok: true, creatorCents: entry.creatorCents });
}
