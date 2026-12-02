// Fee assumptions and tip splits. All money is integer cents.
// Self-contained (no local imports) so node --test can load it directly.

export type Provider = 'stripe' | 'paypal' | 'demo';

/** Published US standard rates (verify against your account before launch). */
export const PROCESSING: Record<Provider, { pct: number; fixedCents: number; label: string }> = {
  stripe: { pct: 0.029, fixedCents: 30, label: '카드 (Stripe) 2.9% + $0.30' },
  paypal: { pct: 0.0349, fixedCents: 49, label: 'PayPal 3.49% + $0.49' },
  demo: { pct: 0, fixedCents: 0, label: '데모 결제 (수수료 없음)' },
};

export const PLATFORM_TIP_TAKE = 0.15;
export const COMMISSION_TAKE = 0.2;
export const TIP_MIN_CENTS = 100;
export const TIP_MAX_CENTS = 50_000;
export const MIN_PAYOUT_CENTS = 1_000;
export const TIP_PRESETS_CENTS = [200, 500, 1000, 2000];

export type Split = { amountCents: number; processingCents: number; platformCents: number; creatorCents: number };

export function processingFee(amountCents: number, provider: Provider): number {
  const p = PROCESSING[provider];
  return Math.round(amountCents * p.pct) + p.fixedCents;
}

/** Creator absorbs processing; platform keeps PLATFORM_TIP_TAKE of the gross. */
export function tipSplit(amountCents: number, provider: Provider): Split {
  assertTipAmount(amountCents);
  const processingCents = processingFee(amountCents, provider);
  const platformCents = Math.round(amountCents * PLATFORM_TIP_TAKE);
  const creatorCents = Math.max(0, amountCents - processingCents - platformCents);
  return { amountCents, processingCents, platformCents, creatorCents };
}

export function assertTipAmount(amountCents: number): void {
  if (!Number.isInteger(amountCents) || amountCents < TIP_MIN_CENTS || amountCents > TIP_MAX_CENTS) {
    throw new RangeError(`후원 금액은 $${TIP_MIN_CENTS / 100}~$${TIP_MAX_CENTS / 100} 사이여야 합니다.`);
  }
}

export const usd = (cents: number) =>
  (cents < 0 ? '−$' : '$') + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
