'use client';
// "Sheet music & related books" under the player. Never on the stage or in broadcasts; viewers can hide it.
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LINK_KINDS, MAX_LINKS, type LinkKind } from '@/lib/links';
import { useI18n } from './I18nProvider';

export type ShownLink = { id: string; kind: LinkKind; title: string; url: string; host: string; paid: boolean };
const HIDE_KEY = 'cy_hide_links';

export default function SongLinks({ songId, links, canEdit, isAdmin }: { songId: string; links: ShownLink[]; canEdit: boolean; isAdmin: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [form, setForm] = useState({ kind: 'sheet' as LinkKind, title: '', url: '', sponsored: false });
  const [err, setErr] = useState('');
  useEffect(() => { try { setHidden(localStorage.getItem(HIDE_KEY) === '1') } catch { /* private mode */ } }, []);
  const setHide = (v: boolean) => { setHidden(v); try { v ? localStorage.setItem(HIDE_KEY, '1') : localStorage.removeItem(HIDE_KEY) } catch { /* */ } };

  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const r = await fetch(`/api/songs/${songId}/links`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
    if (r.ok) { setForm({ ...form, title: '', url: '' }); router.refresh() } else setErr((await r.json().catch(() => ({}))).error ?? 'error');
  }
  async function remove(id: string) {
    await fetch(`/api/songs/${songId}/links?link=${id}`, { method: 'DELETE' });
    router.refresh();
  }

  if (links.length === 0 && !canEdit) return null;
  if (hidden && !canEdit) return <button className="linkish note" onClick={() => setHide(false)}>{t('links.show')}</button>;
  const anyPaid = links.some(l => l.paid);
  return (
    <section className="panel song-links" aria-label={t('links.title')}>
      <div className="panel-head">
        <h3>{t('links.title')}</h3>
        {!canEdit && <button className="linkish note" onClick={() => setHide(true)}>{t('links.hide')}</button>}
      </div>
      {links.length === 0 ? <p className="note">{t('links.empty')}</p> : (
        <ul className="link-list">
          {links.map(l => (
            <li key={l.id}>
              <a href={l.url} target="_blank" rel={`noopener noreferrer${l.paid ? ' sponsored' : ''}`}>
                <span className="pill muted">{t(`links.kind.${l.kind}`)}</span>
                <b>{l.title}</b>
                <span className="note">{l.host}{l.paid ? ` · ${t('links.paid')}` : ''} ↗</span>
              </a>
              {canEdit && <button className="ghost" onClick={() => remove(l.id)} aria-label={t('links.remove', { title: l.title })}>✕</button>}
            </li>
          ))}
        </ul>
      )}
      {anyPaid && <p className="note">{t('links.disclosure')}</p>}
      {canEdit && links.length < MAX_LINKS && (
        <details>
          <summary className="note">{t('links.add')}</summary>
          <form className="link-form" onSubmit={add}>
            <label htmlFor="lk-kind">{t('links.form.kind')}
              <select id="lk-kind" value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as LinkKind })}>
                {LINK_KINDS.map(k => <option key={k} value={k}>{t(`links.kind.${k}`)}</option>)}
              </select>
            </label>
            <label htmlFor="lk-title">{t('links.form.title')}<input id="lk-title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} maxLength={80} required /></label>
            <label htmlFor="lk-url">{t('links.form.url')}<input id="lk-url" type="url" value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} placeholder="https://" required /></label>
            {isAdmin && <label className="check"><input type="checkbox" checked={form.sponsored} onChange={e => setForm({ ...form, sponsored: e.target.checked })} /> {t('links.form.sponsored')}</label>}
            <div><button className="primary">{t('links.form.submit')}</button></div>
            {err && <p className="err" role="alert">{err}</p>}
          </form>
          <p className="note">{t('links.rules')}</p>
        </details>
      )}
    </section>
  );
}
