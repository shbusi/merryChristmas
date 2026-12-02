import { config } from '@/lib/config';
import { getSubscription, toCents, verifyWebhook } from '@/lib/payments/paypal';
import { recordSubscriptionPayment } from '@/lib/payments/record';
import { listLedger, listSubscriptions, patchLedger, upsertSubscription } from '@/lib/store';
import { fail, json } from '@/lib/http';

type Evt = { event_type: string; resource: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function POST(req: Request) {
  const raw = await req.text();
  if (!(await verifyWebhook(req.headers, raw).catch(() => false))) return fail('invalid signature', 400);
  const evt = JSON.parse(raw) as Evt;
  const r = evt.resource;

  switch (evt.event_type) {
    case 'PAYMENT.SALE.COMPLETED': { // recurring subscription charge
      if (!r.billing_agreement_id) break;
      const sub = await getSubscription(r.billing_agreement_id);
      const plan = sub.plan_id === config.paypal.planChurch ? 'church' : 'personal';
      await recordSubscriptionPayment({
        provider: 'paypal', externalId: r.id, subscriptionId: sub.id, plan,
        amountCents: toCents(r.amount?.total), processingCents: toCents(r.transaction_fee?.value),
      });
      break;
    }
    case 'BILLING.SUBSCRIPTION.CANCELLED':
    case 'BILLING.SUBSCRIPTION.EXPIRED': {
      const ex = listSubscriptions().find(s => s.provider === 'paypal' && s.externalId === r.id);
      if (ex) await upsertSubscription({ ...ex, status: 'canceled' });
      break;
    }
    case 'PAYMENT.PAYOUTS-ITEM.FAILED':
    case 'PAYMENT.PAYOUTS-ITEM.RETURNED':
    case 'PAYMENT.PAYOUTS-ITEM.BLOCKED':
    case 'PAYMENT.PAYOUTS-ITEM.UNCLAIMED': {
      // Marking the payout failed puts the amount back into the creator's balance.
      const itemId = r.payout_item?.sender_item_id;
      const entry = listLedger().find(e => e.type === 'payout' && e.provider === 'paypal' && e.externalId === itemId);
      if (entry) await patchLedger(entry.id, { status: 'failed' });
      break;
    }
  }
  return json({ received: true });
}
