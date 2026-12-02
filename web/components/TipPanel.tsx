'use client';
import { useEffect, useRef, useState } from 'react';
import { tipSplit, TIP_PRESETS_CENTS, usd, type Provider } from '@/lib/fees';
import { usePayPalSdk } from './usePayPalSdk';
import { creatorLabel } from '@/lib/display';

type Props = { songId: string; creatorName: string; stripe: boolean; paypalClientId: string | null };

export default function TipPanel({ songId, creatorName, stripe, paypalClientId }: Props) {
  const [amount, setAmount] = useState(500);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const amountRef = useRef(amount);
  amountRef.current = amount;
  const ppBox = useRef<HTMLDivElement>(null);
  const { sdk, failed } = usePayPalSdk(paypalClientId, 'capture');
  const { name } = creatorLabel(creatorName);
  const demoAny = !stripe || !paypalClientId;
  const short = (c: number) => usd(c).replace('.00', '');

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
    setMsg(r.ok ? { ok: true, text: `${name}님께 ${short(amount)} 후원했습니다 (데모). 크리에이터 수령 ${usd(j.creatorCents)}` } : { ok: false, text: j.error });
  }

  const card = tipSplit(amount, 'stripe');
  const pp = tipSplit(amount, 'paypal');

  return (
    <aside className="panel tip-panel" aria-label="후원">
      <div className="panel-head">
        <h3>{name}님 후원하기</h3>
        {demoAny && <span className="pill muted" title="결제 키가 없는 수단은 실제 결제 없이 정산 화면에만 반영됩니다">데모 결제</span>}
      </div>
      <div className="row" role="group" aria-label="후원 금액">
        {TIP_PRESETS_CENTS.map(c => (
          <button key={c} aria-pressed={amount === c} onClick={() => setAmount(c)}>{short(c)}</button>
        ))}
      </div>
      <p className="receive">크리에이터에게 <b>{usd(card.creatorCents)}</b> 전달 <span className="note">(카드 기준)</span></p>
      <button className="gold" onClick={payStripe} disabled={busy}>카드로 {short(amount)} 후원</button>
      {paypalClientId && !failed ? (
        <div ref={ppBox} style={{ minHeight: 44 }} />
      ) : (
        <button onClick={() => { setMsg(null); demo('paypal') }}>PayPal로 {short(amount)} 후원</button>
      )}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
      <details className="fees">
        <summary>수수료 자세히</summary>
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>결제 수단</th><th>수수료</th><th>크리에이터</th></tr></thead>
            <tbody>
              <tr><td>카드</td><td className="num">{usd(card.processingCents + card.platformCents)}</td><td className="num">{usd(card.creatorCents)}</td></tr>
              <tr><td>PayPal</td><td className="num">{usd(pp.processingCents + pp.platformCents)}</td><td className="num">{usd(pp.creatorCents)}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="note" style={{ marginTop: 6 }}>플랫폼 15% + 결제사 수수료 (카드 2.9% + $0.30, PayPal 3.49% + $0.49)</p>
      </details>
    </aside>
  );
}
