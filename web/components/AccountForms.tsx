'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from './I18nProvider';

async function post(url: string, data?: object) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error);
  return j;
}

export function ProfileForm({ name }: { name: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [v, setV] = useState(name);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form className="row" onSubmit={async e => { e.preventDefault(); setMsg(null); try { await post('/api/me', { name: v }); setMsg({ ok: true, text: t('account.saved') }); router.refresh() } catch (x) { setMsg({ ok: false, text: (x as Error).message }) } }}>
      <label htmlFor="pname" style={{ flex: '1 1 220px' }}>{t('auth.name')}<input id="pname" value={v} onChange={e => setV(e.target.value)} /></label>
      <button type="submit">{t('account.save')}</button>
      {msg && <span className={msg.ok ? 'ok' : 'err'} role="status">{msg.text}</span>}
    </form>
  );
}

export function ChurchForms({ joinCode }: { joinCode?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [name, setName] = useState('');
  const [code, setCode] = useState(joinCode ?? '');
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); router.refresh() } catch (x) { setErr((x as Error).message) } };
  return (
    <div className="two">
      <form className="stack" onSubmit={e => { e.preventDefault(); run(() => post('/api/church', { name })) }}>
        <label htmlFor="cname">{t('account.church.create')}<input id="cname" value={name} onChange={e => setName(e.target.value)} placeholder={t('account.church.name.ph')} /></label>
        <div><button type="submit" className="primary">{t('account.church.createBtn')}</button></div>
      </form>
      <form className="stack" onSubmit={e => { e.preventDefault(); run(() => post('/api/church/join', { code })) }}>
        <label htmlFor="ccode">{t('account.church.join')}<input id="ccode" value={code} onChange={e => setCode(e.target.value)} placeholder={t('account.church.code.ph')} /></label>
        <div><button type="submit">{t('account.church.joinBtn')}</button></div>
      </form>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}

export function CopyLine({ value, label }: { value: string; label: string }) {
  const { t } = useI18n();
  const [ok, setOk] = useState(false);
  return (
    <div className="row" style={{ flexWrap: 'nowrap' }}>
      <input readOnly value={value} aria-label={label} onFocus={e => e.currentTarget.select()} />
      <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500) } catch { /* select instead */ } }}>{ok ? t('common.copied') : t('common.copy')}</button>
    </div>
  );
}

export function SignOutButton() {
  const { t } = useI18n();
  return <button type="button" onClick={async () => { await post('/api/auth/signout'); window.location.href = '/' }}>{t('account.signout')}</button>;
}
