'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type C = { id: string; name: string; payoutMethod: 'stripe' | 'paypal' | null; paypalEmail: string };

export default function PayoutSettings({ creators, stripe }: { creators: C[]; stripe: boolean }) {
  const router = useRouter();
  const [id, setId] = useState(creators[0]?.id ?? '');
  const current = creators.find(c => c.id === id);
  const [email, setEmail] = useState(current?.paypalEmail ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function post(url: string, data: object) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return j;
  }

  async function savePaypal(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    try { await post('/api/creators', { creatorId: id, paypalEmail: email }); setMsg({ ok: true, text: 'PayPal 정산 이메일을 저장했습니다.' }); router.refresh() }
    catch (x) { setMsg({ ok: false, text: x instanceof Error ? x.message : '저장하지 못했습니다.' }) }
  }
  async function connectStripe() {
    setMsg(null);
    try { const j = await post('/api/pay/stripe/connect', { creatorId: id }); window.location.href = j.url }
    catch (x) { setMsg({ ok: false, text: x instanceof Error ? x.message : 'Stripe 연결을 시작하지 못했습니다.' }) }
  }

  if (!creators.length) return <div className="panel"><h3>정산 받을 곳 등록</h3><p className="note">곡을 올리면 크리에이터가 만들어집니다.</p></div>;
  return (
    <form className="panel" onSubmit={savePaypal}>
      <h3>정산 받을 곳 등록</h3>
      <label htmlFor="who">크리에이터
        <select id="who" value={id} onChange={e => { setId(e.target.value); setEmail(creators.find(c => c.id === e.target.value)?.paypalEmail ?? '') }}>
          {creators.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label htmlFor="ppEmail">PayPal 이메일 (한국 PayPal 계정도 가능)<input id="ppEmail" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" /></label>
      <div className="row">
        <button type="submit" className="primary">PayPal로 받기</button>
        <button type="button" onClick={connectStripe} disabled={!stripe} title={stripe ? '' : 'STRIPE_SECRET_KEY 설정 후 사용 가능'}>Stripe 계좌 연결 (미국 은행)</button>
      </div>
      <p className="note">Stripe Connect는 미국 은행 계좌와 SSN 또는 ITIN이 필요합니다. 미국 밖 크리에이터는 PayPal을 쓰세요. 지금은 로그인 기능이 없는 데모이므로, 출시 전에 본인 확인을 붙여야 합니다.</p>
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
    </form>
  );
}
