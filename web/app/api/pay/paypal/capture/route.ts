import { paypalEnabled } from '@/lib/config';
import { captureOrder, toCents } from '@/lib/payments/paypal';
import { recordTip } from '@/lib/payments/record';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  if (!paypalEnabled()) return fail('PayPal이 설정되지 않았습니다.', 503);
  const { orderId } = await body<{ orderId: string }>(req);
  if (!orderId || !/^[A-Z0-9]{8,32}$/.test(orderId)) return fail('주문 번호가 올바르지 않습니다.');
  const order = await captureOrder(orderId);
  const unit = order.purchase_units?.[0];
  const cap = unit?.payments?.captures?.[0];
  if (order.status !== 'COMPLETED' || cap?.status !== 'COMPLETED') return fail('결제가 완료되지 않았습니다.', 402);
  // Song comes from custom_id we set server-side when creating the order.
  const [kind, songId] = (cap.custom_id ?? unit.custom_id ?? '').split(':');
  if (kind !== 'tip' || !songId) return fail('후원 정보를 확인할 수 없습니다.', 422);
  const { entry } = await recordTip({
    provider: 'paypal', externalId: cap.id, songId,
    amountCents: toCents(cap.amount.value),
    actualProcessingCents: cap.seller_receivable_breakdown?.paypal_fee ? toCents(cap.seller_receivable_breakdown.paypal_fee.value) : undefined,
    settled: false, // lands in the platform PayPal balance; paid out in the monthly run
  });
  return json({ ok: true, creatorCents: entry.creatorCents });
}
