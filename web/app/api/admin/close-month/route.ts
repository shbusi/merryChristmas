// Close a month: split that month's net subscription revenue × CREATOR_SHARE
// across creators by plays. Idempotent per (month, creator).
import { config } from '@/lib/config';
import { distributeRoyalties, monthPool } from '@/lib/payouts';
import { addLedger, listLedger, listSongs, monthOf, playsFor } from '@/lib/store';
import { body, fail, isAdmin, json } from '@/lib/http';

export async function POST(req: Request) {
  if (!isAdmin(req)) return fail('권한이 없습니다.', 401);
  const b = await body<{ month: string }>(req);
  const month = b.month ?? monthOf();
  if (!/^\d{4}-\d{2}$/.test(month)) return fail('월 형식은 YYYY-MM 입니다.');
  if (listLedger().some(e => e.type === 'royalty' && e.month === month)) return fail(`${month}은 이미 마감되었습니다.`, 409);

  const pool = monthPool(listLedger(), month, config.creatorShare);
  const creatorOf = Object.fromEntries(listSongs({ includeAll: true }).map(s => [s.id, s.creatorId]));
  const shares = distributeRoyalties(pool, playsFor(month), creatorOf);
  if (pool > 0 && Object.keys(shares).length === 0) {
    // Nothing to split by: keep the month open rather than silently dropping the pool.
    return fail(`${month}에는 30초 이상 재생된 곡이 없어 로열티를 나눌 수 없습니다. 재생 기록이 생긴 뒤 다시 마감하세요.`, 409);
  }
  for (const [creatorId, amount] of Object.entries(shares)) {
    if (amount <= 0) continue;
    await addLedger({
      type: 'royalty', provider: 'demo', externalId: `royalty:${month}`, amountCents: amount,
      processingCents: 0, platformCents: 0, creatorCents: amount, creatorId, month, settled: false, status: 'completed',
    });
  }
  return json({ month, poolCents: pool, creators: Object.keys(shares).length, shares });
}
