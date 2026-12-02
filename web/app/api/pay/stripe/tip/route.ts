import { i18nForRequest } from '@/lib/i18n/server';
import { tipSplit, TIP_MIN_CENTS, TIP_MAX_CENTS } from '@/lib/fees';
import { stripeEnabled } from '@/lib/config';
import { createTipCheckout } from '@/lib/payments/stripe';
import { getCreator, getSong } from '@/lib/store';
import { body, cents, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!stripeEnabled()) return fail(t('err.stripeOff'), 503);
  const b = await body<{ songId: string; amountCents: number }>(req);
  const amount = cents(b.amountCents);
  const song = b.songId ? getSong(b.songId) : undefined;
  if (!song || song.status !== 'ready') return fail(t('err.songNotFound'), 404);
  if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail(t('err.tipAmount'));
  const creator = getCreator(song.creatorId);
  const split = tipSplit(amount, 'stripe');
  const session = await createTipCheckout({
    amountCents: amount, songId: song.id, songTitle: song.title, creatorId: song.creatorId,
    connectAccountId: creator?.payoutMethod === 'stripe' ? creator.stripeAccountId : undefined,
    applicationFeeCents: split.platformCents + split.processingCents,
  });
  return json({ url: session.url });
}
