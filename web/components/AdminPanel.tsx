'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { usd } from '@/lib/fees';

type Result = { creator: string; amountCents: number; method: string; status: string };

export default function AdminPanel({ month, live }: { month: string; live: { stripe: boolean; paypal: boolean } }) {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [m, setM] = useState(month);
  const [out, setOut] = useState<string>('');
  const [results, setResults] = useState<Result[]>([]);

  async function call(url: string, data?: object) {
    setOut(''); setResults([]);
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data ?? {}) });
    const j = await r.json();
    if (!r.ok) { setOut(j.error); return }
    if (j.results) setResults(j.results);
    if (j.poolCents !== undefined) setOut(`${j.month} 마감: 풀 ${usd(j.poolCents)}을 ${j.creators}명에게 배분했습니다.`);
    router.refresh();
  }

  return (
    <div className="panel">
      <h3>운영자 정산 실행</h3>
      <p className="note">결제 연동 상태: Stripe {live.stripe ? '연결됨' : '데모'} · PayPal {live.paypal ? '연결됨' : '데모'}</p>
      <label htmlFor="adm">관리자 토큰 (ADMIN_TOKEN, 개발 환경에서는 비워도 됨)<input id="adm" type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" /></label>
      <label htmlFor="mon">마감할 달<input id="mon" value={m} onChange={e => setM(e.target.value)} placeholder="YYYY-MM" /></label>
      <div className="row">
        <button onClick={() => call('/api/admin/close-month', { month: m })}>① 월 마감 (로열티 배분)</button>
        <button onClick={() => call('/api/admin/payouts?dryRun=1')}>② 지급 미리보기</button>
        <button className="primary" onClick={() => call('/api/admin/payouts')}>③ 지급 실행</button>
      </div>
      {out && <p className="note" role="status">{out}</p>}
      {results.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>크리에이터</th><th>금액</th><th>수단</th><th>상태</th></tr></thead>
            <tbody>{results.map((r, i) => <tr key={i}><td>{r.creator}</td><td className="num">{usd(r.amountCents)}</td><td>{r.method}</td><td>{r.status}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
