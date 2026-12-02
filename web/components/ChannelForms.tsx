'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useI18n } from './I18nProvider';

async function call(url: string, method: string, data?: unknown) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? r.statusText);
  return j;
}

/** Schedule a service / worship night for the church channel. */
export function ScheduleForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  const [visibility, setVisibility] = useState('public');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      // datetime-local is the viewer's local time; send an absolute instant
      await call('/api/rooms/schedule', 'POST', { title, visibility, scheduledAt: new Date(when).toISOString() });
      setTitle(''); setWhen(''); router.refresh();
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <form className="schedule-form" onSubmit={submit}>
      <label htmlFor="sch-title">{t('channel.form.title')}<input id="sch-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={100} placeholder={t('channel.form.title.ph')} required /></label>
      <label htmlFor="sch-when">{t('channel.form.when')}<input id="sch-when" type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} required /></label>
      <label htmlFor="sch-vis">{t('room.visibility')}
        <select id="sch-vis" value={visibility} onChange={e => setVisibility(e.target.value)}>
          <option value="public">{t('room.public')}</option>
          <option value="invite">{t('room.invite')}</option>
        </select>
      </label>
      <div><button className="primary" disabled={busy}>{t('channel.form.submit')}</button></div>
      {err && <p className="err" role="alert">{err}</p>}
    </form>
  );
}

export function CancelRoom({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return <button className="ghost" onClick={async () => { if (confirm(t('channel.cancelConfirm'))) { await call(`/api/rooms/${id}/attach`, 'DELETE').catch(() => {}); router.refresh() } }}>{t('channel.cancel')}</button>;
}

/** Local-time formatting (server can't know the viewer's zone). */
export function When({ at }: { at: string }) {
  const { locale } = useI18n();
  const [s, setS] = useState<string | null>(null);
  if (s === null && typeof window !== 'undefined') queueMicrotask(() => setS(new Date(at).toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })));
  return <time dateTime={at} suppressHydrationWarning>{s ?? at.slice(0, 16).replace('T', ' ')}</time>;
}
