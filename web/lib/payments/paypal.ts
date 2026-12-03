// PayPal REST (Orders v2 for tips, Subscriptions via JS SDK, Payouts for creators).
// Plain fetch, no SDK dependency.
import { config, paypalApi } from '../config';

let token: { value: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const { clientId, secret } = config.paypal;
  if (!clientId || !secret) throw new Error('PayPal credentials are not set');
  const res = await fetch(`${paypalApi()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${clientId}:${secret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`PayPal auth failed (${res.status})`);
  const j = await res.json() as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return token.value;
}

async function api<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const res = await fetch(`${paypalApi()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'PayPal-Request-Id': idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`PayPal ${path} failed (${res.status}): ${JSON.stringify(j).slice(0, 300)}`);
  return j as T;
}

const dollars = (cents: number) => (cents / 100).toFixed(2);

export async function createTipOrder(p: { amountCents: number; songId: string; songTitle: string; creatorId: string }) {
  return api<{ id: string }>('POST', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [{
      amount: { currency_code: 'USD', value: dollars(p.amountCents) },
      description: `Tip: ${p.songTitle}`.slice(0, 127),
      custom_id: `tip:${p.songId}:${p.creatorId}`, // read back on capture; never trust the client for this
    }],
    application_context: { shipping_preference: 'NO_SHIPPING', brand_name: 'Gido Room' },
  });
}

/** One-time support of any amount to Gido Room itself. */
export async function createGiftOrder(amountCents: number) {
  return api<{ id: string }>('POST', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [{ amount: { currency_code: 'USD', value: dollars(amountCents) }, description: 'Gido Room support', custom_id: 'gift' }],
    application_context: { shipping_preference: 'NO_SHIPPING', brand_name: 'Gido Room' },
  });
}

type Capture = {
  id: string;
  status: string;
  purchase_units: { custom_id?: string; payments: { captures: { id: string; status: string; amount: { value: string }; seller_receivable_breakdown?: { paypal_fee?: { value: string } }; custom_id?: string }[] } }[];
};
export async function captureOrder(orderId: string) {
  return api<Capture>('POST', `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, undefined, `cap-${orderId}`);
}

export const toCents = (v: string | undefined) => Math.round(parseFloat(v ?? '0') * 100);

/** Batch payout to creators' PayPal emails. sender_batch_id makes retries safe. */
export async function sendPayouts(batchId: string, items: { email: string; amountCents: number; creatorId: string }[]) {
  return api<{ batch_header: { payout_batch_id: string; batch_status: string } }>('POST', '/v1/payments/payouts', {
    sender_batch_header: { sender_batch_id: batchId, email_subject: 'Your Gido Room creator payout' },
    items: items.map(i => ({
      recipient_type: 'EMAIL',
      receiver: i.email,
      amount: { currency: 'USD', value: dollars(i.amountCents) },
      sender_item_id: `${batchId}-${i.creatorId}`,
      note: 'Gido Room creator payout',
    })),
  });
}

export async function getSubscription(id: string) {
  return api<{ id: string; status: string; plan_id: string }>('GET', `/v1/billing/subscriptions/${encodeURIComponent(id)}`);
}

/** Verify a webhook with PayPal's verification endpoint (requires PAYPAL_WEBHOOK_ID). */
export async function verifyWebhook(headers: Headers, rawBody: string): Promise<boolean> {
  if (!config.paypal.webhookId) return false;
  const r = await api<{ verification_status: string }>('POST', '/v1/notifications/verify-webhook-signature', {
    auth_algo: headers.get('paypal-auth-algo'),
    cert_url: headers.get('paypal-cert-url'),
    transmission_id: headers.get('paypal-transmission-id'),
    transmission_sig: headers.get('paypal-transmission-sig'),
    transmission_time: headers.get('paypal-transmission-time'),
    webhook_id: config.paypal.webhookId,
    webhook_event: JSON.parse(rawBody),
  });
  return r.verification_status === 'SUCCESS';
}
