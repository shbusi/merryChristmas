// Stripe: card tips (Checkout), subscriptions (Checkout), creator payouts (Connect Express).
import Stripe from 'stripe';
import { config } from '../config';

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!config.stripe.secretKey) throw new Error('STRIPE_SECRET_KEY is not set');
  client ||= new Stripe(config.stripe.secretKey);
  return client;
}

/**
 * Tip checkout. If the creator has a Connect account the charge goes straight to them
 * (destination charge) and we keep application_fee = platform cut + estimated processing,
 * so the money never sits in our balance. Otherwise it lands on the platform and is
 * paid out later with the rest of the creator's balance.
 */
export async function createTipCheckout(p: {
  amountCents: number; songId: string; songTitle: string; creatorId: string;
  connectAccountId?: string; applicationFeeCents: number;
}) {
  return stripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: { currency: 'usd', unit_amount: p.amountCents, product_data: { name: `Tip: ${p.songTitle}` } },
    }],
    payment_intent_data: {
      metadata: { kind: 'tip', songId: p.songId, creatorId: p.creatorId },
      ...(p.connectAccountId ? { application_fee_amount: p.applicationFeeCents, transfer_data: { destination: p.connectAccountId } } : {}),
    },
    metadata: { kind: 'tip', songId: p.songId, creatorId: p.creatorId, connected: p.connectAccountId ? '1' : '0' },
    success_url: `${config.appUrl}/sing/${p.songId}?tip=success`,
    cancel_url: `${config.appUrl}/sing/${p.songId}?tip=cancel`,
  });
}

/** One-time support of any amount to Gido Room itself. */
export async function createGiftCheckout(amountCents: number) {
  return stripe().checkout.sessions.create({
    mode: 'payment',
    submit_type: 'donate',
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: amountCents, product_data: { name: 'Gido Room support' } } }],
    payment_intent_data: { metadata: { kind: 'gift' } },
    metadata: { kind: 'gift' },
    success_url: `${config.appUrl}/support?sub=success`,
    cancel_url: `${config.appUrl}/support?sub=cancel`,
  });
}

export async function createSubscriptionCheckout(plan: 'personal' | 'church', owner: { ownerType: string; ownerId: string }, email: string) {
  const price = plan === 'personal' ? config.stripe.pricePersonal : config.stripe.priceChurch;
  if (!price) throw new Error(`STRIPE_PRICE_${plan.toUpperCase()} is not set`);
  return stripe().checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    customer_email: email,
    metadata: { kind: 'subscription', plan, ...owner },
    subscription_data: { metadata: { plan, ...owner } },
    success_url: `${config.appUrl}/support?sub=success`,
    cancel_url: `${config.appUrl}/support?sub=cancel`,
  });
}

/** Create (once) and return an onboarding link for a creator's Express account. */
export async function connectOnboardingLink(creatorId: string, existingAccountId?: string) {
  const accountId = existingAccountId ?? (await stripe().accounts.create({
    type: 'express',
    country: 'US',
    capabilities: { transfers: { requested: true } },
    metadata: { creatorId },
  })).id;
  const link = await stripe().accountLinks.create({
    account: accountId,
    type: 'account_onboarding',
    refresh_url: `${config.appUrl}/creators?connect=refresh`,
    return_url: `${config.appUrl}/creators?connect=done`,
  });
  return { accountId, url: link.url };
}

export async function transferToCreator(accountId: string, amountCents: number, idempotencyKey: string) {
  return stripe().transfers.create(
    { amount: amountCents, currency: 'usd', destination: accountId, description: 'Gido Room creator payout' },
    { idempotencyKey },
  );
}
