// Turn confirmed payments into ledger entries. Called only from webhooks / server-side
// capture, never with amounts supplied by the browser.
import { processingFee, tipSplit, type Provider } from '../fees';
import { addLedger, getSong, monthOf, upsertSubscription } from '../store';

export async function recordTip(p: {
  provider: Provider; externalId: string; songId: string; amountCents: number;
  actualProcessingCents?: number; settled: boolean;
}) {
  const song = getSong(p.songId);
  if (!song) throw new Error(`unknown song ${p.songId}`);
  const split = tipSplit(p.amountCents, p.provider);
  const processingCents = p.actualProcessingCents ?? split.processingCents;
  const creatorCents = Math.max(0, p.amountCents - processingCents - split.platformCents);
  return addLedger({
    type: 'tip', provider: p.provider, externalId: p.externalId,
    amountCents: p.amountCents, processingCents, platformCents: split.platformCents, creatorCents,
    creatorId: song.creatorId, songId: song.id, settled: p.settled, status: 'completed',
  });
}

export async function recordSubscriptionPayment(p: {
  provider: Provider; externalId: string; subscriptionId: string; plan: 'personal' | 'church';
  amountCents: number; processingCents: number; owner?: { ownerType: 'user' | 'church'; ownerId: string } | null;
}) {
  // owner only when known, so renewals from webhooks don't erase it
  await upsertSubscription({ provider: p.provider, externalId: p.subscriptionId, plan: p.plan, status: 'active', ...(p.owner ?? {}) });
  return addLedger({
    type: 'subscription', provider: p.provider, externalId: p.externalId,
    amountCents: p.amountCents, processingCents: p.processingCents, platformCents: 0, creatorCents: 0,
    month: monthOf(), settled: false, status: 'completed',
  });
}

/** One-time support given to Gido Room itself. Counts toward that month's creator pool like monthly support. */
export async function recordGift(p: { provider: Provider; externalId: string; amountCents: number; actualProcessingCents?: number }) {
  return addLedger({
    type: 'gift', provider: p.provider, externalId: p.externalId,
    amountCents: p.amountCents, processingCents: p.actualProcessingCents ?? processingFee(p.amountCents, p.provider),
    platformCents: 0, creatorCents: 0, month: monthOf(), settled: false, status: 'completed',
  });
}
