'use client';
import { useState } from 'react';
import Link from 'next/link';
import { LOCALES } from '@/lib/i18n/locales';
import TrackEditor, { emptyTrack, type TrackDraft } from './TrackEditor';
import { useI18n } from './I18nProvider';

export default function AddTrackForm({ songId, originalLang, lineCount, defaultBy }: { songId: string; originalLang: string; lineCount: number; defaultBy: string }) {
  const { t, locale } = useI18n();
  const [by, setBy] = useState(defaultBy);
  const [track, setTrack] = useState<TrackDraft>(emptyTrack(locale !== originalLang ? locale : LOCALES.find(l => l !== originalLang)!));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (track.rights === 'licensed') { setMsg({ ok: false, text: t('upload.track.licensedBlocked') }); return }
    setBusy(true);
    try {
      const r = await fetch(`/api/songs/${songId}/tracks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...track, by }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setMsg({ ok: true, text: t('addTrack.done') });
      setTrack(emptyTrack(track.lang));
    } catch (x) {
      setMsg({ ok: false, text: x instanceof Error ? x.message : t('common.failed') });
    } finally { setBusy(false) }
  }

  return (
    <form className="panel steps-form" onSubmit={submit} noValidate>
      <label htmlFor="by">{t('addTrack.by')}<input id="by" value={by} onChange={e => setBy(e.target.value)} required placeholder={t('upload.creator.ph')} /></label>
      <TrackEditor idx={0} value={track} onChange={setTrack} originalLang={originalLang} lineCount={lineCount} />
      {msg && <p className={msg.ok ? 'ok' : 'err'} role="status">{msg.text} {msg.ok && <Link href={`/sing/${songId}`}>{t('upload.singNow')}</Link>}</p>}
      <div><button type="submit" className="primary" disabled={busy || track.rights === 'licensed'}>{t('addTrack.submit')}</button></div>
    </form>
  );
}
