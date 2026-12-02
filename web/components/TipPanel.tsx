'use client';
import { useEffect, useRef, useState } from 'react';
import { tipSplit, TIP_PRESETS_CENTS, type Provider } from '@/lib/fees';
import { usePayPalSdk } from './usePayPalSdk';
import { creatorLabel } from '@/lib/display';
import { useI18n } from './I18nProvider';

type Props = { songId: string; creatorName: string; stripe: boolean; paypalClientId: string | null };

export default function TipPanel({ songId, creatorName, stripe, paypalClientId }: Props) {
  const { t, money, moneyExact } = useI18n();
  const [amount, setAmount] = useState(500);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRef = useRef(amount);
  amountRef.current = amount;
  const ppBox = useRef<HTMLDivElement>(null);
  const { sdk, failed } = usePayPalSdk(paypalClientId, 'capture');
  const { name } = creatorLabel(creatorName);
  const demoAny = !stripe || !paypalClientId;
  const tRef = useRef({ t, moneyExact });
  tRef.current = { t, moneyExact };

  // Real PayPal buttons (when configured). Amount is read at click time.
  useEffect(() => {
    if (!sdk || !ppBox.current) return;
    const buttons = sdk.Buttons({
      style: { layout: 'horizontal', tagline: false, height: 40, label: 'paypal' },
      createOrder: async () => {
        const r = await fetch('/api/pay/paypal/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ songId, amountCents: amountRef.current }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        return j.id;
      },
      onApprove: async ({ orderID }) => {
        const r = await fetch('/api/pay/paypal/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: orderID }) });
        const j = await r.json();
        const { t: tt, moneyExact: mx } = tRef.current;
        setMsg(r.ok ? { ok: true, text: tt('tip.done', { name, amount: mx(amountRef.current), creator: mx(j.creatorCents) }) } : { ok: false, text: j.error });
      },
      onError: () => setMsg({ ok: false, text: tRef.current.t('tip.err.paypal') }),
    });
    const el = ppBox.current;
    buttons.render(el).catch(() => {});
    return () => { buttons.close(); el.textContent = '' };
  }, [sdk, songId, name]);

  async function payStripe() {
    setBusy(true); setMsg(null);
    try {
      if (!stripe) return await demo('stripe');
      const r = await fetch('/api/pay/stripe/tip', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ songId, amountCents: amount }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      window.location.href = j.url;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : t('tip.err.start') });
    } finally { setBusy(false) }
  }

  async function demo(provider: Provider) {
    const r = await fetch('/api/pay/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'tip', provider, songId, amountCents: amount }) });
    const j = await r.json();
    setMsg(r.ok ? { ok: true, text: `${t('tip.done', { name, amount: money(amount), creator: moneyExact(j.creatorCents) })} ${t('common.demoNote')}` } : { ok: false, text: j.error });
  }

  const card = tipSplit(amount, 'stripe');
  const pp = tipSplit(amount, 'paypal');

  return (
    <aside className="panel tip-panel" aria-label={t('tip.aria')}>
      <div className="panel-head">
        <h3>{t('tip.title', { name })}</h3>
        {demoAny && <span className="pill muted" title={t('common.demoHelp')}>{t('common.demo')}</span>}
      </div>
      <div className="row" role="group" aria-label={t('tip.amount')}>
        {TIP_PRESETS_CENTS.map(c => (
          <button key={c} aria-pressed={amount === c} onClick={() => setAmount(c)}>{money(c)}</button>
        ))}
      </div>
      <p className="receive">{t('tip.receive.before')} <b>{moneyExact(card.creatorCents)}</b> {t('tip.receive.after')} <span className="note">{t('tip.receive.basis')}</span></p>
      <button className="gold" onClick={payStripe} disabled={busy}>{t('tip.card', { amount: money(amount) })}</button>
      {paypalClientId && !failed ? (
        <div ref={ppBox} style={{ minHeight: 44 }} />
      ) : (
        <button onClick={() => { setMsg(null); demo('paypal') }}>{t('tip.paypal', { amount: money(amount) })}</button>
      )}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
      <details className="fees">
        <summary>{t('tip.fees')}</summary>
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>{t('tip.col.method')}</th><th>{t('tip.col.fee')}</th><th>{t('tip.col.creator')}</th></tr></thead>
            <tbody>
              <tr><td>{t('tip.method.card')}</td><td className="num">{moneyExact(card.processingCents + card.platformCents)}</td><td className="num">{moneyExact(card.creatorCents)}</td></tr>
              <tr><td>PayPal</td><td className="num">{moneyExact(pp.processingCents + pp.platformCents)}</td><td className="num">{moneyExact(pp.creatorCents)}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="note" style={{ marginTop: 6 }}>{t('tip.feeNote')}</p>
      </details>
    </aside>
  );
}
