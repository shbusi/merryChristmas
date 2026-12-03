// Royalty pool distribution and creator balances. Pure functions, integer cents.

export type LedgerEntry = {
  id: string;
  type: 'tip' | 'subscription' | 'gift' | 'royalty' | 'payout';   // gift = one-time support to Gido Room itself
  provider: 'stripe' | 'paypal' | 'demo';
  externalId: string;          // provider id; unique per (provider, externalId) for idempotent webhooks
  amountCents: number;         // gross for tip/subscription/gift, creator amount for royalty/payout
  processingCents: number;
  platformCents: number;
  creatorCents: number;        // creator's share (tip / royalty), payout amount for payout
  creatorId?: string;
  songId?: string;
  month?: string;              // YYYY-MM, for subscription, gift & royalty
  settled: boolean;            // true = money already reached the creator (e.g. Stripe Connect destination charge)
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
};

/**
 * Split poolCents across creators by play share, exact to the cent
 * (largest remainder method, ties broken by creator id for determinism).
 */
export function distributeRoyalties(
  poolCents: number,
  playsBySong: Record<string, number>,
  creatorOfSong: Record<string, string>,
): Record<string, number> {
  const playsByCreator: Record<string, number> = {};
  for (const [song, n] of Object.entries(playsBySong)) {
    const c = creatorOfSong[song];
    if (!c || n <= 0) continue;
    playsByCreator[c] = (playsByCreator[c] ?? 0) + n;
  }
  const total = Object.values(playsByCreator).reduce((a, b) => a + b, 0);
  if (total === 0 || poolCents <= 0) return {};
  const rows = Object.entries(playsByCreator).map(([id, n]) => {
    const exact = (poolCents * n) / total;
    return { id, floor: Math.floor(exact), rem: exact - Math.floor(exact) };
  });
  let left = poolCents - rows.reduce((a, r) => a + r.floor, 0);
  rows.sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id));
  for (const r of rows) { if (left <= 0) break; r.floor++; left-- }
  return Object.fromEntries(rows.map(r => [r.id, r.floor]));
}

/** Money owed to each creator that hasn't been delivered yet. */
export function creatorBalances(ledger: LedgerEntry[]): Record<string, number> {
  const bal: Record<string, number> = {};
  for (const e of ledger) {
    if (!e.creatorId || e.status === 'failed') continue;
    if (e.type === 'payout') bal[e.creatorId] = (bal[e.creatorId] ?? 0) - e.creatorCents;
    else if ((e.type === 'tip' || e.type === 'royalty') && !e.settled && e.status === 'completed')
      bal[e.creatorId] = (bal[e.creatorId] ?? 0) + e.creatorCents;
  }
  return bal;
}

/** Net support for a month (monthly support + one-time gifts to Gido Room) → creator pool. */
export function monthPool(ledger: LedgerEntry[], month: string, creatorShare: number): number {
  const net = ledger
    .filter(e => (e.type === 'subscription' || e.type === 'gift') && e.month === month && e.status === 'completed')
    .reduce((a, e) => a + e.amountCents - e.processingCents, 0);
  return Math.floor(net * creatorShare);
}
