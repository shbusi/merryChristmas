// Pay every creator whose unpaid balance ≥ MIN_PAYOUT_CENTS, through the method
// they chose: Stripe Connect transfer or PayPal Payouts. Providers that aren't
// configured are paid as demo entries when demo mode is allowed, so the flow is visible.
import { i18nForRequest } from '@/lib/i18n/server';
import { paypalEnabled, stripeEnabled } from '@/lib/config';
import { MIN_PAYOUT_CENTS } from '@/lib/fees';
import { creatorBalances } from '@/lib/payouts';
import { sendPayouts } from '@/lib/payments/paypal';
import { transferToCreator } from '@/lib/payments/stripe';
import { addLedger, listCreators, listLedger, newId, patchLedger } from '@/lib/store';
import { fail, isAdmin, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!isAdmin(req)) return fail(t('err.unauthorized'), 401);
  const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';
  // Demo payouts move no money; allowed in development or with DEMO_MODE=1 (public demo deploys).
  const demoAllowed = process.env.NODE_ENV !== 'production' || process.env.DEMO_MODE === '1';
  const balances = creatorBalances(listLedger());
  const batchId = newId('payout');
  // status is a catalog code (admin.result.<status>) so the browser shows it in the reader's language
  const results: { creator: string; amountCents: number; method: string; status: string; detail?: string }[] = [];
  const paypalItems: { email: string; amountCents: number; creatorId: string }[] = [];

  for (const c of listCreators()) {
    const amount = balances[c.id] ?? 0;
    if (amount < MIN_PAYOUT_CENTS) { if (amount > 0) results.push({ creator: c.name, amountCents: amount, method: '-', status: 'carry' }); continue }
    if (!c.payoutMethod) { results.push({ creator: c.name, amountCents: amount, method: '-', status: 'noMethod' }); continue }
    if (dryRun) { results.push({ creator: c.name, amountCents: amount, method: c.payoutMethod, status: 'planned' }); continue }

    const live = c.payoutMethod === 'stripe' ? stripeEnabled() && !!c.stripeAccountId : paypalEnabled() && !!c.paypalEmail;
    if (!live && !demoAllowed) { results.push({ creator: c.name, amountCents: amount, method: c.payoutMethod, status: 'needSetup' }); continue }

    const externalId = `${batchId}-${c.id}`;
    // Write the payout first (pending) so a crash can't pay twice.
    const { entry } = await addLedger({
      type: 'payout', provider: live ? c.payoutMethod : 'demo', externalId, amountCents: amount,
      processingCents: 0, platformCents: 0, creatorCents: amount, creatorId: c.id, settled: true, status: 'pending',
    });
    if (!live) { await patchLedger(entry.id, { status: 'completed' }); results.push({ creator: c.name, amountCents: amount, method: c.payoutMethod, status: 'demoPaid' }); continue }
    if (c.payoutMethod === 'stripe') {
      try {
        await transferToCreator(c.stripeAccountId!, amount, externalId);
        await patchLedger(entry.id, { status: 'completed' });
        results.push({ creator: c.name, amountCents: amount, method: 'stripe', status: 'paid' });
      } catch (e) {
        await patchLedger(entry.id, { status: 'failed' });
        results.push({ creator: c.name, amountCents: amount, method: 'stripe', status: 'failed', detail: e instanceof Error ? e.message : String(e) });
      }
    } else {
      paypalItems.push({ email: c.paypalEmail!, amountCents: amount, creatorId: c.id });
    }
  }

  if (paypalItems.length) {
    const pending = listLedger().filter(e => e.type === 'payout' && e.externalId.startsWith(batchId) && e.provider === 'paypal');
    try {
      await sendPayouts(batchId, paypalItems);
      // Individual item failures arrive later via webhook and flip the entry to failed.
      for (const e of pending) await patchLedger(e.id, { status: 'completed' });
      paypalItems.forEach(i => results.push({ creator: listCreators().find(c => c.id === i.creatorId)!.name, amountCents: i.amountCents, method: 'paypal', status: 'requested' }));
    } catch (e) {
      for (const p of pending) await patchLedger(p.id, { status: 'failed' });
      results.push({ creator: `PayPal ×${paypalItems.length}`, amountCents: paypalItems.reduce((a, i) => a + i.amountCents, 0), method: 'paypal', status: 'failed', detail: e instanceof Error ? e.message : String(e) });
    }
  }
  return json({ batchId: dryRun ? null : batchId, dryRun, results });
}
