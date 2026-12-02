'use client';
// Worship order (콘티) editor: pick songs, set each song's key, reorder, then run the order from the first song.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { IconPlay } from './Icons';
import { useI18n } from './I18nProvider';

export type Catalog = { id: string; title: string; keys: number[]; durationSec: number }[];
type Item = { songId: string; key: number; note?: string };
const keyLabel = (k: number) => (k > 0 ? `+${k}` : String(k));

export function NewSetlist() {
  const { t } = useI18n();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const r = await fetch('/api/setlists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, date, items: [] }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) router.push(`/setlists/${j.id}`); else setErr(j.error ?? 'error');
  }
  return (
    <form className="schedule-form" onSubmit={submit}>
      <label htmlFor="sl-title">{t('set.form.title')}<input id="sl-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={80} placeholder={t('set.form.title.ph')} required /></label>
      <label htmlFor="sl-date">{t('set.form.date')}<input id="sl-date" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <div><button className="primary">{t('set.form.create')}</button></div>
      {err && <p className="err" role="alert">{err}</p>}
    </form>
  );
}

export default function SetlistEditor({ id, initial, catalog, canEdit }: { id: string; initial: { title: string; date?: string; items: Item[] }; catalog: Catalog; canEdit: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(initial.items);
  const [title, setTitle] = useState(initial.title);
  const [date, setDate] = useState(initial.date ?? '');
  const [pick, setPick] = useState('');
  const [state, setState] = useState<'saved' | 'saving' | 'error'>('saved');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const song = (sid: string) => catalog.find(s => s.id === sid);

  // autosave shortly after each change, so there is no "save" step to forget before Sunday
  function save(next: { items?: Item[]; title?: string; date?: string }) {
    setState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const r = await fetch(`/api/setlists/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
      setState(r.ok ? 'saved' : 'error');
    }, 500);
  }
  const change = (next: Item[]) => { setItems(next); save({ items: next, title, date }) };
  const move = (i: number, d: -1 | 1) => { const n = [...items]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; change(n) };
  const total = items.reduce((a, it) => a + (song(it.songId)?.durationSec ?? 0), 0);

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head">
        <div className="stack">
          <Link href="/setlists" className="note" style={{ textDecoration: 'none' }}>← {t('set.title')}</Link>
          {canEdit ? (
            <div className="set-head-row">
              <input className="set-title" value={title} aria-label={t('set.form.title')} maxLength={80} onChange={e => { setTitle(e.target.value); if (e.target.value.trim()) save({ items, title: e.target.value, date }) }} />
              <input type="date" value={date} aria-label={t('set.form.date')} onChange={e => { setDate(e.target.value); save({ items, title, date: e.target.value }) }} />
            </div>
          ) : <h1>{title}</h1>}
          <p className="note" role="status">
            {t('set.summary', { n: items.length, min: Math.max(1, Math.round(total / 60)) })}
            {canEdit && <> · {t(`set.state.${state}`)}</>}
          </p>
        </div>
        {items.length > 0 && <Link className="btn primary big" href={`/sing/${items[0].songId}?set=${id}&i=0`}><IconPlay />{t('set.start')}</Link>}
      </div>

      <ol className="set-items">
        {items.length === 0 && <li className="empty">{t('set.empty')}</li>}
        {items.map((it, i) => {
          const s = song(it.songId);
          if (!s) return null;
          return (
            <li key={`${it.songId}-${i}`} className="set-item">
              <span className="set-n num">{i + 1}</span>
              <div className="stack" style={{ gap: 6, flex: '1 1 220px', minWidth: 0 }}>
                <Link href={`/sing/${it.songId}?set=${id}&i=${i}`}><b>{s.title}</b></Link>
                {canEdit
                  ? <input value={it.note ?? ''} placeholder={t('set.note.ph')} aria-label={t('set.note')} maxLength={80} onChange={e => change(items.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} />
                  : it.note ? <span className="note">{it.note}</span> : null}
              </div>
              <div className="ctl" role="group" aria-label={t('player.key')}>{t('player.key')}
                {canEdit && <button type="button" aria-label={t('player.keyDown')} disabled={!s.keys.includes(it.key - 1)} onClick={() => change(items.map((x, j) => (j === i ? { ...x, key: x.key - 1 } : x)))}>♭</button>}
                <b className="num">{keyLabel(it.key)}</b>
                {canEdit && <button type="button" aria-label={t('player.keyUp')} disabled={!s.keys.includes(it.key + 1)} onClick={() => change(items.map((x, j) => (j === i ? { ...x, key: x.key + 1 } : x)))}>♯</button>}
              </div>
              {canEdit && (
                <div className="row" style={{ gap: 4 }}>
                  <button type="button" aria-label={t('set.up', { title: s.title })} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" aria-label={t('set.down', { title: s.title })} disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="ghost" aria-label={t('set.remove', { title: s.title })} onClick={() => change(items.filter((_, j) => j !== i))}>✕</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {canEdit ? (
        <div className="panel">
          <label htmlFor="set-pick">{t('set.add')}
            <div className="set-add">
              <select id="set-pick" value={pick} onChange={e => setPick(e.target.value)}>
                <option value="">{t('set.add.ph')}</option>
                {catalog.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
              <button type="button" className="primary" disabled={!pick || items.length >= 30} onClick={() => { change([...items, { songId: pick, key: 0 }]); setPick('') }}>{t('set.add.btn')}</button>
            </div>
          </label>
          <div><button type="button" className="ghost" onClick={async () => { if (confirm(t('set.deleteConfirm'))) { await fetch(`/api/setlists/${id}`, { method: 'DELETE' }); router.push('/setlists') } }}>{t('set.delete')}</button></div>
        </div>
      ) : <p className="note">{t('set.readOnly')} <Link href="/pricing">{t('nav.pricing')} →</Link></p>}
    </div>
  );
}

/** Bar shown above the player while running a worship order. */
export function SetlistBar({ setId, title, index, items }: { setId: string; title: string; index: number; items: { songId: string; title: string; key: number }[] }) {
  const { t } = useI18n();
  const prev = items[index - 1], next = items[index + 1];
  const href = (i: number) => `/sing/${items[i].songId}?set=${setId}&i=${i}`;
  return (
    <nav className="set-bar" aria-label={t('set.barAria', { title })}>
      <Link href={`/setlists/${setId}`} className="set-bar-title"><b>{title}</b> <span className="note num">{index + 1} / {items.length}</span></Link>
      <span className="set-bar-nav">
        {prev ? <Link className="btn" href={href(index - 1)}>← {prev.title}</Link> : <span />}
        {next ? <Link className="btn primary" href={href(index + 1)}>{t('set.next')}: {next.title} ({keyLabel(next.key)}) →</Link> : <span className="pill">{t('set.last')}</span>}
      </span>
    </nav>
  );
}
