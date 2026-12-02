'use client';
import { useEffect, useRef, useState } from 'react';
import { usePayPalSdk } from './usePayPalSdk';

type Props = { plan: 'personal' | 'church'; stripe: boolean; paypalClientId: string | null; paypalPlanId: string | null };

export default function SubscribeButtons({ plan, stripe, paypalClientId, paypalPlanId }: Props) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const { sdk, failed } = usePayPalSdk(paypalClientId, 'subscription');

  useEffect(() => {
    if (!sdk || !box.current || !paypalPlanId) return;
    const b = sdk.Buttons({
      style: { layout: 'horizontal', tagline: false, height: 40, label: 'subscribe' },
      createSubscription: (_d, actions) => actions.subscription.create({ plan_id: paypalPlanId }),
      onApprove: async ({ subscriptionID }) => {
        const r = await fetch('/api/pay/paypal/subscription', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscriptionId: subscriptionID }) });
        const j = await r.json();
        setMsg(r.ok ? { ok: true, text: 'PayPal 구독이 시작되었습니다.' } : { ok: false, text: j.error });
      },
      onError: () => setMsg({ ok: false, text: 'PayPal 구독 중 문제가 생겼습니다.' }),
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
      if (!stripe) { await post('/api/pay/demo', { kind: 'subscription', provider: 'stripe', plan }); setMsg({ ok: true, text: '데모 구독 결제가 기록되었습니다 (정산 화면의 로열티 풀에 반영).' }); return }
      const j = await post('/api/pay/stripe/subscribe', { plan });
      window.location.href = j.url;
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : '결제를 시작하지 못했습니다.' }) }
  }
  async function demoPaypal() {
    setMsg(null);
    try { await post('/api/pay/demo', { kind: 'subscription', provider: 'paypal', plan }); setMsg({ ok: true, text: '데모 PayPal 구독 결제가 기록되었습니다.' }) }
    catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : '실패했습니다.' }) }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <button className="primary" onClick={card}>카드로 구독{!stripe && ' (데모)'}</button>
      {paypalClientId && !failed ? <div ref={box} style={{ minHeight: 44 }} /> : <button onClick={demoPaypal}>PayPal로 구독 (데모)</button>}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
    </div>
  );
}
