'use client';
// Operator queue for reported live-chat messages.
import { useEffect, useState } from 'react';
import { useI18n } from './I18nProvider';

type Item = { roomId: string; msgId: string; roomTitle: string; text: string; author: string; authorBanned: boolean; hidden: string | null; count: number; reasons: string[] };

export default function ReportsQueue() {
  const { t } = useI18n();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState('');
  const load = () => fetch('/api/admin/reports').then(async r => { if (r.ok) setItems(await r.json()); else setErr(t('admin.reports.denied')) });
  useEffect(() => { load() }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function act(i: Item, action: string) {
    const r = await fetch('/api/admin/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomId: i.roomId, msgId: i.msgId, action }) });
    if (r.ok) load(); else setErr((await r.json().catch(() => ({}))).error ?? 'error');
  }
  return (
    <section className="panel">
      <h2>{t('admin.reports')}</h2>
      {err && <p className="note">{err}</p>}
      {items && items.length === 0 && <p className="note">{t('admin.reports.none')}</p>}
      <ul className="room-list reports">
        {items?.map(i => (
          <li key={i.msgId} className="report-item">
            <div className="stack" style={{ gap: 2, flex: '1 1 240px', minWidth: 0 }}>
              <span className="note">{i.roomTitle} · {t('admin.reports.count', { n: i.count })} · {i.reasons.map(r => t(`chat.reason.${r}`)).join(', ')}{i.hidden ? ` · ${t('admin.reports.hidden')}` : ''}</span>
              <span><b>{i.author}</b>{i.authorBanned ? ` (${t('admin.reports.banned')})` : ''}: {i.text}</span>
            </div>
            <div className="row">
              <button className="ghost" onClick={() => act(i, 'dismiss')}>{t('admin.reports.dismiss')}</button>
              <button onClick={() => act(i, 'remove')}>{t('admin.reports.remove')}</button>
              <button className="danger" onClick={() => act(i, 'ban')}>{t('admin.reports.ban')}</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
