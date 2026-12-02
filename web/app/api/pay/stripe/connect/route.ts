import { stripeEnabled } from '@/lib/config';
import { connectOnboardingLink } from '@/lib/payments/stripe';
import { getCreator, patchCreator } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

// NOTE: MVP has no login. Before launch, require the signed-in creator to match creatorId.
export async function POST(req: Request) {
  if (!stripeEnabled()) return fail('Stripe가 설정되지 않았습니다.', 503);
  const { creatorId } = await body<{ creatorId: string }>(req);
  const creator = creatorId ? getCreator(creatorId) : undefined;
  if (!creator) return fail('크리에이터를 찾을 수 없습니다.', 404);
  const { accountId, url } = await connectOnboardingLink(creator.id, creator.stripeAccountId);
  await patchCreator(creator.id, { stripeAccountId: accountId, payoutMethod: 'stripe' });
  return json({ url });
}
