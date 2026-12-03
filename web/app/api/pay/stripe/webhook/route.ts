import type Stripe from 'stripe';
import { config } from '@/lib/config';
import { processingFee } from '@/lib/fees';
import { stripe } from '@/lib/payments/stripe';
import { recordGift, recordSubscriptionPayment, recordTip } from '@/lib/payments/record';
import { listSubscriptions, upsertSubscription } from '@/lib/store';
import { fail, json } from '@/lib/http';

export async function POST(req: Request) {
  if (!config.stripe.secretKey || !config.stripe.webhookSecret) return fail('Stripe webhook not configured', 503);
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(raw, req.headers.get('stripe-signature') ?? '', config.stripe.webhookSecret);
  } catch {
    return fail('invalid signature', 400);
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const s = event.data.object as Stripe.Checkout.Session;
      if (s.mode === 'payment' && s.metadata?.kind === 'tip' && s.payment_status === 'paid' && s.metadata.songId) {
        await recordTip({
          provider: 'stripe',
          externalId: String(s.payment_intent ?? s.id),
          songId: s.metadata.songId,
          amountCents: s.amount_total ?? 0,
          settled: s.metadata.connected === '1', // destination charge: creator already has the money
        });
      }
      if (s.mode === 'payment' && s.metadata?.kind === 'gift' && s.payment_status === 'paid' && s.amount_total) {
        await recordGift({ provider: 'stripe', externalId: String(s.payment_intent ?? s.id), amountCents: s.amount_total });
      }
      break;
    }
    case 'invoice.paid': {
      const inv = event.data.object as Stripe.Invoice & { subscription_details?: { metadata?: Record<string, string> } };
      const subId = typeof inv.subscription === 'string' ? inv.subscription : inv.subscription?.id;
      if (!subId || !inv.amount_paid) break;
      const md = inv.subscription_details?.metadata ?? {};
      const plan = md.plan === 'church' ? 'church' : 'personal';
      const owner = (md.ownerType === 'user' || md.ownerType === 'church') && md.ownerId ? { ownerType: md.ownerType as 'user' | 'church', ownerId: md.ownerId } : null;
      await recordSubscriptionPayment({
        provider: 'stripe', externalId: inv.id!, subscriptionId: subId, plan,
        amountCents: inv.amount_paid, processingCents: processingFee(inv.amount_paid, 'stripe'), owner,
      });
      break;
    }
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription;
      const ex = listSubscriptions().find(s => s.provider === 'stripe' && s.externalId === sub.id);
      if (ex) await upsertSubscription({ ...ex, status: 'canceled' });
      break;
    }
  }
  return json({ received: true });
}
