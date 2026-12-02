'use client';
import { useState } from 'react';
import { useI18n } from './I18nProvider';

export default function SignInForm({ next }: { next: string }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [devLink, setDevLink] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setDevLink(''); setBusy(true);
    try {
      const r = await fetch('/api/auth/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, name, next, adult }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (j.devLink) setDevLink(j.devLink);
      setMsg({ ok: true, text: j.sent ? t('auth.sent', { email }) : t('auth.devSent') });
    } catch (x) {
      setMsg({ ok: false, text: x instanceof Error ? x.message : t('common.failed') });
    } finally { setBusy(false) }
  }

  return (
    <form className="panel" onSubmit={submit} noValidate style={{ maxWidth: 520 }}>
      <label htmlFor="email">{t('auth.email')}<input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" /></label>
      <label htmlFor="name">{t('auth.name')}<input id="name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder={t('auth.name.ph')} /></label>
      <label className="check"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} /> {t('auth.age')}</label>
      <p className="note">{t('auth.ageHelp')}</p>
      <div><button type="submit" className="primary" disabled={busy}>{busy ? t('auth.sending') : t('auth.send')}</button></div>
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</p>}
      {devLink && <p className="banner">{t('auth.devLinkLabel')} <a href={devLink}>{t('auth.devLink')}</a></p>}
    </form>
  );
}
