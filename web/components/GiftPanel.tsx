'use client';
// One-time support of any amount to Gido Room itself (not to one song's creator; that is TipPanel).
import { useEffect, useRef, useState } from 'react';
import { TIP_MAX_CENTS, TIP_MIN_CENTS } from '@/lib/fees';
import { usePayPalSdk } from './usePayPalSdk';
import { useI18n } from './I18nProvider';

const PRESETS = [500, 1000, 2500, 5000];

export default function GiftPanel({ stripe, paypalClientId }: { stripe: boolean; paypalClientId: string | null }) {
  const { t, money, moneyExact } = useI18n();
  const [amount, setAmount] = useState(1000);
  const [custom, setCustom] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = Number.isInteger(amount) && amount >= TIP_MIN_CENTS && amount <= TIP_MAX_CENTS;
  const show = (c: number) => (c % 100 ? moneyExact(c) : money(c));
  const live = useRef({ amount, valid, t, show });
  live.current = { amount, valid, t, show };
  const ppBox = useRef<HTMLDivElement>(null);
  const { sdk, failed } = usePayPalSdk(paypalClientId, 'capture');

  useEffect(() => {
    if (!sdk || !ppBox.current) return;
    const buttons = sdk.Buttons({
      style: { layout: 'horizontal', tagline: false, height: 40, label: 'paypal' },
      createOrder: async () => {
        const r = await fetch('/api/pay/paypal/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'gift', amountCents: live.current.amount }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        return j.id;
      },
      onApprove: async ({ orderID }) => {
        const r = await fetch('/api/pay/paypal/capture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: orderID }) });
        const j = await r.json();
        const c = live.current;
        setMsg(r.ok ? { ok: true, text: c.t('gift.done', { amount: c.show(c.amount) }) } : { ok: false, text: j.error });
      },
      onError: () => setMsg({ ok: false, text: live.current.valid ? live.current.t('tip.err.paypal') : live.current.t('gift.range', { min: live.current.show(TIP_MIN_CENTS), max: live.current.show(TIP_MAX_CENTS) }) }),
    });
    const el = ppBox.current;
    buttons.render(el).catch(() => {});
    return () => { buttons.close(); el.textContent = '' };
  }, [sdk]);

  function typed(v: string) {
    setCustom(v);
    const n = Number(v.replace(',', '.'));
    setAmount(v.trim() && Number.isFinite(n) ? Math.round(n * 100) : 0);
  }
  async function demo(provider: 'stripe' | 'paypal') {
    const r = await fetch('/api/pay/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'gift', provider, amountCents: amount }) });
    const j = await r.json();
    setMsg(r.ok ? { ok: true, text: `${t('gift.done', { amount: show(amount) })} ${t('common.demoNote')}` } : { ok: false, text: j.error });
  }
  async function card() {
    setBusy(true); setMsg(null);
    try {
      if (!stripe) return await demo('stripe');
      const r = await fetch('/api/pay/stripe/gift', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amountCents: amount }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      window.location.href = j.url;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : t('tip.err.start') });
    } finally { setBusy(false) }
  }

  return (
    <section className="panel gift-panel">
      <h2>{t('gift.title')}</h2>
      <p className="note">{t('gift.who')}</p>
      <div className="row" role="group" aria-label={t('tip.amount')}>
        {PRESETS.map(c => (
          <button key={c} aria-pressed={!custom && amount === c} onClick={() => { setCustom(''); setAmount(c) }}>{money(c)}</button>
        ))}
        <label className="gift-custom">
          <span>{t('gift.custom')}</span>
          <span className="gift-input"><span aria-hidden="true">$</span>
            <input type="text" inputMode="decimal" value={custom} onChange={e => typed(e.target.value)} placeholder="15" aria-invalid={!!custom && !valid} />
          </span>
        </label>
      </div>
      {!valid && !!custom && <p className="err" role="alert">{t('gift.range', { min: show(TIP_MIN_CENTS), max: show(TIP_MAX_CENTS) })}</p>}
      <div className="gift-pay">
        <button className="gold" onClick={card} disabled={busy || !valid}>{t('tip.card', { amount: valid ? show(amount) : '' })}</button>
        {paypalClientId && !failed
          ? <div ref={ppBox} style={{ minHeight: 44 }} />
          : <button onClick={() => { setMsg(null); demo('paypal') }} disabled={!valid}>{t('tip.paypal', { amount: valid ? show(amount) : '' })}</button>}
      </div>
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
    </section>
  );
}
