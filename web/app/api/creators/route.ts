import { getCreator, patchCreator } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Set PayPal payout email. NOTE: MVP has no login; before launch, require the
// signed-in creator to own creatorId, and confirm the email (PayPal sends to it).
export async function POST(req: Request) {
  const b = await body<{ creatorId: string; paypalEmail: string }>(req);
  const creator = b.creatorId ? getCreator(b.creatorId) : undefined;
  if (!creator) return fail('크리에이터를 찾을 수 없습니다.', 404);
  const email = String(b.paypalEmail ?? '').trim();
  if (!EMAIL.test(email)) return fail('PayPal 이메일 주소를 확인하세요.');
  await patchCreator(creator.id, { payoutMethod: 'paypal', paypalEmail: email });
  return json({ ok: true });
}
