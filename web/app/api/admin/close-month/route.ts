// Close a month: split that month's net subscription revenue × CREATOR_SHARE
// across creators by plays. Idempotent per (month, creator).
import { i18nForRequest } from '@/lib/i18n/server';
import { config } from '@/lib/config';
import { distributeRoyalties, monthPool } from '@/lib/payouts';
import { addLedger, listLedger, listSongs, monthOf, playsFor } from '@/lib/store';
import { body, fail, isAdmin, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!isAdmin(req)) return fail(t('err.unauthorized'), 401);
  const b = await body<{ month: string }>(req);
  const month = b.month ?? monthOf();
  if (!/^\d{4}-\d{2}$/.test(month)) return fail(t('err.monthFormat'));
  if (listLedger().some(e => e.type === 'royalty' && e.month === month)) return fail(t('err.monthClosed', { month }), 409);

  const pool = monthPool(listLedger(), month, config.creatorShare);
  const creatorOf = Object.fromEntries(listSongs({ includeAll: true }).map(s => [s.id, s.creatorId]));
  const shares = distributeRoyalties(pool, playsFor(month), creatorOf);
  if (pool > 0 && Object.keys(shares).length === 0) {
    // Nothing to split by: keep the month open rather than silently dropping the pool.
    return fail(t('err.noPlays', { month }), 409);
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
