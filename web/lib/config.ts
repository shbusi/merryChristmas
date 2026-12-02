// Server-side configuration. Anything missing switches that feature to demo mode.
const env = (k: string) => process.env[k]?.trim() || undefined;

export const config = {
  appUrl: env('APP_URL') ?? 'http://localhost:3000',
  adminToken: env('ADMIN_TOKEN'),
  creatorShare: Number(env('CREATOR_SHARE') ?? 0.5),
  prices: { personal: 699, church: 3900 }, // cents per month, shown in UI

  stripe: {
    secretKey: env('STRIPE_SECRET_KEY'),
    webhookSecret: env('STRIPE_WEBHOOK_SECRET'),
    pricePersonal: env('STRIPE_PRICE_PERSONAL'),
    priceChurch: env('STRIPE_PRICE_CHURCH'),
  },
  paypal: {
    clientId: env('NEXT_PUBLIC_PAYPAL_CLIENT_ID'),
    secret: env('PAYPAL_CLIENT_SECRET'),
    env: (env('PAYPAL_ENV') ?? 'sandbox') as 'sandbox' | 'live',
    webhookId: env('PAYPAL_WEBHOOK_ID'),
    planPersonal: env('PAYPAL_PLAN_PERSONAL'),
    planChurch: env('PAYPAL_PLAN_CHURCH'),
  },
  r2: {
    accountId: env('R2_ACCOUNT_ID'),
    accessKeyId: env('R2_ACCESS_KEY_ID'),
    secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    bucket: env('R2_BUCKET'),
  },
};

export const stripeEnabled = () => !!config.stripe.secretKey;
export const paypalEnabled = () => !!(config.paypal.clientId && config.paypal.secret);
export const r2Enabled = () => !!(config.r2.accountId && config.r2.accessKeyId && config.r2.secretAccessKey && config.r2.bucket);
export const paypalApi = () => config.paypal.env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
