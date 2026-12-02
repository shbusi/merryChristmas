import { tipSplit, TIP_MIN_CENTS, TIP_MAX_CENTS } from '@/lib/fees';
import { stripeEnabled } from '@/lib/config';
import { createTipCheckout } from '@/lib/payments/stripe';
import { getCreator, getSong } from '@/lib/store';
import { body, cents, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  if (!stripeEnabled()) return fail('Stripe가 설정되지 않았습니다.', 503);
  const b = await body<{ songId: string; amountCents: number }>(req);
  const amount = cents(b.amountCents);
  const song = b.songId ? getSong(b.songId) : undefined;
  if (!song || song.status !== 'ready') return fail('곡을 찾을 수 없습니다.', 404);
  if (amount === null || amount < TIP_MIN_CENTS || amount > TIP_MAX_CENTS) return fail('후원 금액이 올바르지 않습니다.');
  const creator = getCreator(song.creatorId);
  const split = tipSplit(amount, 'stripe');
  const session = await createTipCheckout({
    amountCents: amount, songId: song.id, songTitle: song.title, creatorId: song.creatorId,
    connectAccountId: creator?.payoutMethod === 'stripe' ? creator.stripeAccountId : undefined,
    applicationFeeCents: split.platformCents + split.processingCents,
  });
  return json({ url: session.url });
}
