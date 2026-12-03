import { i18nForRequest } from '@/lib/i18n/server';
import { paypalEnabled } from '@/lib/config';
import { TIP_MAX_CENTS, TIP_MIN_CENTS } from '@/lib/fees';
import { createGiftOrder, createTipOrder } from '@/lib/payments/paypal';
import { getSong } from '@/lib/store';
import { body, cents, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!paypalEnabled()) return fail(t('err.paypalOff'), 503);
  const b = await body<{ songId?: string; kind?: string; amountCents: number }>(req);
  const amount = cents(b.amountCents);
  if (b.kind === 'gift') {   // support to Gido Room itself, no song
    if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail(t('err.tipAmount'));
    return json({ id: (await createGiftOrder(amount)).id });
  }
  const song = b.songId ? getSong(b.songId) : undefined;
  if (!song || song.status !== 'ready') return fail(t('err.songNotFound'), 404);
  if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail(t('err.tipAmount'));
  const order = await createTipOrder({ amountCents: amount, songId: song.id, songTitle: song.title, creatorId: song.creatorId });
  return json({ id: order.id });
}
