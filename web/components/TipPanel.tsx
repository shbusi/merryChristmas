'use client';
import { useEffect, useRef, useState } from 'react';
import { tipSplit, TIP_PRESETS_CENTS, usd, type Provider } from '@/lib/fees';
import { usePayPalSdk } from './usePayPalSdk';

type Props = { songId: string; creatorName: string; stripe: boolean; paypalClientId: string | null };

export default function TipPanel({ songId, creatorName, stripe, paypalClientId }: Props) {
  const [amount, setAmount] = useState(500);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRef = useRef(amount);
  amountRef.current = amount;
  const ppBox = useRef<HTMLDivElement>(null);
  const { sdk, failed } = usePayPalSdk(paypalClientId, 'capture');
  const name = creatorName.replace(/^예시:\s*/, '');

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
        setMsg(r.ok ? { ok: true, text: `${name}님께 후원했습니다. 크리에이터 수령액 ${usd(j.creatorCents)}` } : { ok: false, text: j.error });
      },
      onError: () => setMsg({ ok: false, text: 'PayPal 결제 중 문제가 생겼습니다. 다시 시도하세요.' }),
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
      setMsg({ ok: false, text: e instanceof Error ? e.message : '결제를 시작하지 못했습니다.' });
    } finally { setBusy(false) }
  }

  async function demo(provider: Provider) {
    const r = await fetch('/api/pay/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'tip', provider, songId, amountCents: amount }) });
    const j = await r.json();
    setMsg(r.ok ? { ok: true, text: `데모 결제: ${name}님께 ${usd(amount)} 후원 (크리에이터 수령 ${usd(j.creatorCents)})` } : { ok: false, text: j.error });
  }

  const card = tipSplit(amount, 'stripe');
  const pp = tipSplit(amount, 'paypal');

  return (
    <aside className="panel" aria-label="후원">
      <h3>{name}님 후원하기</h3>
      <div className="row" role="group" aria-label="후원 금액">
        {TIP_PRESETS_CENTS.map(c => (
          <button key={c} aria-pressed={amount === c} onClick={() => setAmount(c)}>{usd(c).replace('.00', '')}</button>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>결제 수단</th><th>수수료</th><th>크리에이터</th></tr></thead>
          <tbody>
            <tr><td>카드</td><td className="num">{usd(card.processingCents + card.platformCents)}</td><td className="num">{usd(card.creatorCents)}</td></tr>
            <tr><td>PayPal</td><td className="num">{usd(pp.processingCents + pp.platformCents)}</td><td className="num">{usd(pp.creatorCents)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="note">수수료 = 플랫폼 15% + 결제사 수수료 (카드 2.9%+$0.30, PayPal 3.49%+$0.49)</p>
      <button className="gold" onClick={payStripe} disabled={busy}>카드로 {usd(amount).replace('.00', '')} 후원{!stripe && ' (데모)'}</button>
      {paypalClientId && !failed ? (
        <div ref={ppBox} style={{ minHeight: 44 }} />
      ) : (
        <button onClick={() => { setMsg(null); demo('paypal') }}>PayPal로 {usd(amount).replace('.00', '')} 후원 (데모)</button>
      )}
      {(!stripe || !paypalClientId) && <p className="note">결제 키가 없는 수단은 데모 결제로 처리되어 정산 화면에만 반영됩니다.</p>}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
    </aside>
  );
}
