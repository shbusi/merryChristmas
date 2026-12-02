'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { creatorLabel } from '@/lib/display';
import { useI18n } from './I18nProvider';

type C = { id: string; name: string; payoutMethod: 'stripe' | 'paypal' | null; paypalEmail: string };

export default function PayoutSettings({ creators, stripe }: { creators: C[]; stripe: boolean }) {
  const { t } = useI18n();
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
    try { await post('/api/creators', { creatorId: id, paypalEmail: email }); setMsg({ ok: true, text: t('payout.saved') }); router.refresh() }
    catch (x) { setMsg({ ok: false, text: x instanceof Error ? x.message : t('common.failed') }) }
  }
  async function connectStripe() {
    setMsg(null);
    try { const j = await post('/api/pay/stripe/connect', { creatorId: id }); window.location.href = j.url }
    catch (x) { setMsg({ ok: false, text: x instanceof Error ? x.message : t('common.failed') }) }
  }

  if (!creators.length) return <div className="panel"><h3>{t('payout.title')}</h3><p className="note">{t('payout.empty')}</p></div>;
  return (
    <form className="panel" onSubmit={savePaypal}>
      <h3>{t('payout.title')}</h3>
      <label htmlFor="who">{t('payout.creator')}
        <select id="who" value={id} onChange={e => { setId(e.target.value); setEmail(creators.find(c => c.id === e.target.value)?.paypalEmail ?? '') }}>
          {creators.map(c => { const l = creatorLabel(c.name); return <option key={c.id} value={c.id}>{l.name}{l.example ? ` (${t('common.example')})` : ''}</option> })}
        </select>
      </label>
      <label htmlFor="ppEmail">{t('payout.paypalEmail')}<input id="ppEmail" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" /></label>
      <div className="row">
        <button type="submit" className="primary">{t('payout.usePaypal')}</button>
        <button type="button" onClick={connectStripe} disabled={!stripe} title={stripe ? '' : t('payout.stripeOff')}>{t('payout.useStripe')}</button>
      </div>
      <p className="note">{t('payout.help')}</p>
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
    </form>
  );
}
