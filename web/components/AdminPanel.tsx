'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { creatorLabel } from '@/lib/display';
import { useI18n } from './I18nProvider';

type Result = { creator: string; amountCents: number; method: string; status: string; detail?: string };

export default function AdminPanel({ month, live }: { month: string; live: { stripe: boolean; paypal: boolean } }) {
  const { t, moneyExact } = useI18n();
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
    if (j.poolCents !== undefined) setOut(t('admin.closed', { month: j.month, pool: moneyExact(j.poolCents), n: j.creators }));
    router.refresh();
  }

  const conn = (on: boolean) => (on ? t('admin.connected') : t('common.demo'));

  return (
    <div className="panel">
      <h3>{t('admin.panel')}</h3>
      <p className="note">{t('admin.status', { stripe: conn(live.stripe), paypal: conn(live.paypal) })}</p>
      <label htmlFor="adm">{t('admin.token')}<input id="adm" type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" /></label>
      <label htmlFor="mon">{t('admin.month')}<input id="mon" value={m} onChange={e => setM(e.target.value)} placeholder="YYYY-MM" /></label>
      <div className="row">
        <button onClick={() => call('/api/admin/close-month', { month: m })}>{t('admin.close')}</button>
        <button onClick={() => call('/api/admin/payouts?dryRun=1')}>{t('admin.preview')}</button>
        <button className="primary" onClick={() => call('/api/admin/payouts')}>{t('admin.pay')}</button>
      </div>
      {out && <p className="note" role="status">{out}</p>}
      {results.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('payout.creator')}</th><th>{t('admin.col.amount')}</th><th>{t('admin.col.method')}</th><th>{t('admin.col.status')}</th></tr></thead>
            <tbody>{results.map((r, i) => (
              <tr key={i}>
                <td>{creatorLabel(r.creator).name}</td>
                <td className="num">{moneyExact(r.amountCents)}</td>
                <td>{r.method}</td>
                <td>{t(`admin.result.${r.status}`, { detail: r.detail ?? '' })}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
