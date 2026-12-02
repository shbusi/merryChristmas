'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { LOCALE_NAMES, LOCALES } from '@/lib/i18n/locales';
import SyncEditor from './SyncEditor';
import TrackEditor, { emptyTrack, type TrackDraft } from './TrackEditor';
import { useI18n } from './I18nProvider';

type Status = { id: string; status: 'processing' | 'ready' | 'failed'; error?: string } | null;

function FileField({ id, name, label, hint, required, accept = 'audio/*' }: { id: string; name: string; label: string; hint: string; required?: boolean; accept?: string }) {
  const { t } = useI18n();
  const [file, setFile] = useState<string>('');
  return (
    <div className="stack" style={{ gap: 4 }}>
      <span style={{ fontSize: '.85rem', fontWeight: 500, color: 'var(--muted)' }}>{label}</span>
      <label className="file" htmlFor={id}>
        <input id={id} name={name} type="file" accept={accept} required={required}
          onChange={e => setFile(e.currentTarget.files?.[0]?.name ?? '')} />
        <span className="btn" aria-hidden="true">{file ? t('upload.file.change') : t('upload.file.pick')}</span>
        <span className="name">{file || hint}</span>
      </label>
    </div>
  );
}

export default function UploadForm({ creatorName, defaultName }: { creatorName: string | null; defaultName: string }) {
  const { t, locale } = useI18n();
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Status>(null);
  const [rights, setRights] = useState('pd');
  const [lang, setLang] = useState<string>(locale);
  const [tracks, setTracks] = useState<TrackDraft[]>([]);
  const [syncOpen, setSyncOpen] = useState(false);
  const lrcRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!job || job.status !== 'processing') return;
    const tm = setInterval(async () => {
      const r = await fetch(`/api/songs/${job.id}`);
      if (r.ok) { const j = await r.json(); if (j.status !== 'processing') setJob({ id: job.id, status: j.status, error: j.error }) }
    }, 2000);
    return () => clearInterval(tm);
  }, [job]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    if (tracks.some(x => x.rights === 'licensed')) { setErr(t('upload.track.licensedBlocked')); return }
    setBusy(true);
    try {
      const fd = new FormData(e.currentTarget);
      fd.set('tracks', JSON.stringify(tracks));
      const r = await fetch('/api/upload', { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setJob({ id: j.id, status: 'processing' });
    } catch (x) {
      setErr(x instanceof Error ? x.message : t('upload.err.generic'));
    } finally { setBusy(false) }
  }

  const blocked = rights === 'licensed';
  const nextLang = () => LOCALES.find(l => l !== lang && !tracks.some(x => x.lang === l)) ?? 'en';
  const failMsg = (code?: string) => (code && /^upload\.\w+$/.test(code) ? t(`err.${code}`) : code ?? '');

  return (
    <form ref={formRef} className="panel steps-form" onSubmit={submit} noValidate>
      <fieldset>
        <legend><span className="n">1</span>{t('upload.s1')}</legend>
        <label htmlFor="title">{t('upload.title')}<input id="title" name="title" required placeholder={t('upload.title.ph')} /></label>
        <label htmlFor="creatorName">{t('upload.creator')}<input id="creatorName" name="creatorName" required defaultValue={creatorName ?? defaultName} readOnly={!!creatorName} placeholder={t('upload.creator.ph')} />{creatorName && <span className="note">{t('upload.creator.fixed')}</span>}</label>
      </fieldset>
      <hr />
      <fieldset>
        <legend><span className="n">2</span>{t('upload.s2')}</legend>
        <label className="radio"><input type="radio" name="rights" value="pd" checked={rights === 'pd'} onChange={() => setRights('pd')} /><span><b>{t('upload.rights.pd')}</b><small>{t('upload.rights.pd.help')}</small></span></label>
        <label className="radio"><input type="radio" name="rights" value="original" checked={rights === 'original'} onChange={() => setRights('original')} /><span><b>{t('upload.rights.original')}</b><small>{t('upload.rights.original.help')}</small></span></label>
        <label className="radio"><input type="radio" name="rights" value="licensed" checked={rights === 'licensed'} onChange={() => setRights('licensed')} /><span><b>{t('upload.rights.licensed')}</b><small>{t('upload.rights.licensed.help')}</small></span></label>
        {blocked && <p className="banner">{t('upload.rights.blocked')}</p>}
        <label htmlFor="source">{t('upload.source')}<input id="source" name="source" placeholder={t('upload.source.ph')} /></label>
      </fieldset>
      <hr />
      <fieldset disabled={blocked}>
        <legend><span className="n">3</span>{t('upload.s3')}</legend>
        <FileField id="mr" name="mr" label={t('upload.mr')} hint={t('upload.mr.hint')} required />
        <FileField id="guide" name="guide" label={t('upload.guide')} hint={t('upload.guide.hint')} />
        <FileField id="midi" name="midi" label={t('upload.midi')} hint={t('upload.midi.hint')} accept=".mid,.midi,audio/midi" />
        <details>
          <summary className="note">{t('upload.parts')}</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            <p className="note">{t('upload.parts.help')}</p>
            {(['alto', 'tenor', 'bass'] as const).map(p => <FileField key={p} id={`part_${p}`} name={`part_${p}`} label={t(`practice.part.${p}`)} hint={t('upload.guide.hint')} />)}
          </div>
        </details>
      </fieldset>
      <hr />
      <fieldset disabled={blocked}>
        <legend><span className="n">4</span>{t('upload.s4')}</legend>
        <label htmlFor="lang">{t('upload.lang')}
          <select id="lang" name="lang" value={lang} onChange={e => { setLang(e.target.value); setTracks(ts => ts.filter(x => x.lang !== e.target.value)) }}>
            {LOCALES.map(l => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
          </select>
        </label>
        <div className="sync-box">
          <div className="panel-head">
            <span><b>{t('sync.title')}</b> <span className="note">{t('sync.lede')}</span></span>
            <button type="button" aria-expanded={syncOpen} onClick={() => setSyncOpen(!syncOpen)}>{syncOpen ? t('sync.close') : t('sync.open')}</button>
          </div>
          {syncOpen && (
            <SyncEditor lang={lang}
              getAudio={() => (formRef.current?.elements.namedItem('mr') as HTMLInputElement | null)?.files?.[0] ?? null}
              onApply={lrc => { if (lrcRef.current) lrcRef.current.value = lrc; setSyncOpen(false); lrcRef.current?.focus() }} />
          )}
        </div>
        <label htmlFor="lrc">{t('upload.lrc')}<textarea ref={lrcRef} id="lrc" name="lrc" required spellCheck={false} lang={lang} placeholder={'[00:04.00]…\n[00:08.50]…'} /></label>
        <label className="check"><input type="checkbox" name="attest" /> {t('upload.attest')}</label>
      </fieldset>
      <hr />
      <fieldset disabled={blocked}>
        <legend><span className="n">5</span>{t('upload.s5')}</legend>
        <p className="note">{t('upload.s5.help')}</p>
        {tracks.map((tr, i) => (
          <TrackEditor key={i} idx={i} value={tr} originalLang={lang}
            onChange={v => setTracks(ts => ts.map((x, j) => (j === i ? v : x)))}
            onRemove={() => setTracks(ts => ts.filter((_, j) => j !== i))} />
        ))}
        <div><button type="button" onClick={() => setTracks(ts => [...ts, emptyTrack(nextLang())])} disabled={tracks.length >= 12}>{t('upload.track.add')}</button></div>
      </fieldset>
      {err && <p className="err" role="alert">{err}</p>}
      {job?.status === 'processing' && <p className="note" role="status">{t('upload.processing')}</p>}
      {job?.status === 'ready' && <p className="ok" role="status">{t('upload.ready')} <Link href={`/sing/${job.id}`}>{t('upload.singNow')}</Link></p>}
      {job?.status === 'failed' && <p className="err" role="alert">{t('upload.failed', { error: failMsg(job.error) })}</p>}
      <div><button type="submit" className="primary" disabled={busy || blocked || job?.status === 'processing'}>{busy ? t('upload.uploading') : t('upload.submit')}</button></div>
    </form>
  );
}
