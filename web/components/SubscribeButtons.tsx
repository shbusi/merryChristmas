'use client';
import { useEffect, useRef, useState } from 'react';
import { usePayPalSdk } from './usePayPalSdk';
import { useI18n } from './I18nProvider';

type Props = { plan: 'personal' | 'church'; stripe: boolean; paypalClientId: string | null; paypalPlanId: string | null; gate?: 'signin' | 'church' | null };

export default function SubscribeButtons(props: Props) {
  const { t } = useI18n();
  if (props.gate === 'signin') return <a className="btn primary" href="/signin?next=/pricing">{t('auth.signinToSubscribe')}</a>;
  if (props.gate === 'church') return <div className="stack" style={{ gap: 6 }}><p className="note">{t('account.church.needed')}</p><a className="btn primary" href="/account">{t('account.church.createBtn')}</a></div>;
  return <Buttons {...props} />;
}

function Buttons({ plan, stripe, paypalClientId, paypalPlanId }: Props) {
  const { t } = useI18n();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { sdk, failed } = usePayPalSdk(paypalClientId, 'subscription');
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!sdk || !box.current || !paypalPlanId) return;
    const b = sdk.Buttons({
      style: { layout: 'horizontal', tagline: false, height: 40, label: 'subscribe' },
      createSubscription: (_d, actions) => actions.subscription.create({ plan_id: paypalPlanId }),
      onApprove: async ({ subscriptionID }) => {
        const r = await fetch('/api/pay/paypal/subscription', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscriptionId: subscriptionID }) });
        const j = await r.json();
        setMsg(r.ok ? { ok: true, text: tRef.current('sub.paypalStarted') } : { ok: false, text: j.error });
      },
      onError: () => setMsg({ ok: false, text: tRef.current('sub.err.paypal') }),
    });
    const el = box.current;
    b.render(el).catch(() => {});
    return () => { b.close(); el.textContent = '' };
  }, [sdk, paypalPlanId]);

  async function post(url: string, data: object) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j;
  }
  async function card() {
    setMsg(null);
    try {
      if (!stripe) { await post('/api/pay/demo', { kind: 'subscription', provider: 'stripe', plan }); setMsg({ ok: true, text: t('sub.demoDone') }); return }
      const j = await post('/api/pay/stripe/subscribe', { plan });
      window.location.href = j.url;
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : t('tip.err.start') }) }
  }
  async function demoPaypal() {
    setMsg(null);
    try { await post('/api/pay/demo', { kind: 'subscription', provider: 'paypal', plan }); setMsg({ ok: true, text: t('sub.demoDonePaypal') }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : t('common.failed') }) }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <button className="primary" onClick={card}>{t('sub.card')}</button>
      {paypalClientId && !failed ? <div ref={box} style={{ minHeight: 44 }} /> : <button onClick={demoPaypal}>{t('sub.paypal')}</button>}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
    </div>
  );
}
