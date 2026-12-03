import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tipSplit, processingFee } from '../lib/fees.ts';
import { creatorBalances, distributeRoyalties, monthPool, type LedgerEntry } from '../lib/payouts.ts';

test('tip split: $5 by card and PayPal', () => {
  assert.deepEqual(tipSplit(500, 'stripe'), { amountCents: 500, processingCents: 45, platformCents: 75, creatorCents: 380 });
  assert.deepEqual(tipSplit(500, 'paypal'), { amountCents: 500, processingCents: 66, platformCents: 75, creatorCents: 359 });
  assert.equal(processingFee(699, 'stripe'), 50);
});

test('tip amount bounds', () => {
  assert.throws(() => tipSplit(99, 'stripe'), RangeError);
  assert.throws(() => tipSplit(50001, 'stripe'), RangeError);
  assert.throws(() => tipSplit(150.5, 'stripe'), RangeError);
});

test('royalties sum exactly to the pool', () => {
  const shares = distributeRoyalties(1000, { a: 1, b: 1, c: 1 }, { a: 'x', b: 'y', c: 'z' });
  assert.equal(Object.values(shares).reduce((s, v) => s + v, 0), 1000);
  assert.deepEqual(Object.values(shares).sort(), [333, 333, 334]);
});

test('royalties merge songs by creator and skip unknown songs', () => {
  const shares = distributeRoyalties(900, { s1: 2, s2: 1, ghost: 50 }, { s1: 'x', s2: 'x' });
  assert.deepEqual(shares, { x: 900 });
  assert.deepEqual(distributeRoyalties(900, {}, {}), {});
});

const e = (p: Partial<LedgerEntry>): LedgerEntry => ({
  id: Math.random().toString(36), type: 'tip', provider: 'paypal', externalId: 'x', amountCents: 0, processingCents: 0,
  platformCents: 0, creatorCents: 0, settled: false, status: 'completed', createdAt: '', ...p,
});

test('balances: unsettled tips + royalties − payouts; failed payouts restore balance', () => {
  const ledger = [
    e({ creatorId: 'x', creatorCents: 380 }),
    e({ creatorId: 'x', creatorCents: 380, settled: true }),          // Stripe Connect: already paid
    e({ creatorId: 'x', type: 'royalty', creatorCents: 1200 }),
    e({ creatorId: 'x', type: 'payout', creatorCents: 1000, status: 'pending' }),
    e({ creatorId: 'x', type: 'payout', creatorCents: 500, status: 'failed' }),
  ];
  assert.deepEqual(creatorBalances(ledger), { x: 580 });
});

test('month pool = net subscription revenue × share', () => {
  const ledger = [
    e({ type: 'subscription', month: '2026-12', amountCents: 699, processingCents: 50 }),
    e({ type: 'subscription', month: '2026-12', amountCents: 3900, processingCents: 143 }),
    e({ type: 'subscription', month: '2026-11', amountCents: 699, processingCents: 50 }),
  ];
  assert.equal(monthPool(ledger, '2026-12', 0.5), Math.floor((699 - 50 + 3900 - 143) * 0.5));
});

test('one-time gifts to Gido Room join the month pool; song tips do not', () => {
  const e = (p: Partial<LedgerEntry>): LedgerEntry => ({ id: 'x', type: 'gift', provider: 'demo', externalId: 'x', amountCents: 0, processingCents: 0, platformCents: 0, creatorCents: 0, settled: false, status: 'completed', createdAt: '', ...p });
  const ledger = [
    e({ type: 'gift', month: '2026-12', amountCents: 1500, processingCents: 74 }),
    e({ type: 'subscription', month: '2026-12', amountCents: 699, processingCents: 50 }),
    e({ type: 'gift', month: '2026-12', amountCents: 9900, status: 'failed' }),
    e({ type: 'tip', month: '2026-12', amountCents: 500 }),
  ];
  assert.equal(monthPool(ledger, '2026-12', 0.5), Math.floor((1500 - 74 + 699 - 50) * 0.5));
});
