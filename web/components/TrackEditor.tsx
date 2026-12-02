'use client';
// One extra-language lyric track: translation (a line per original line) or singable lyrics.
import { LOCALE_NAMES, LOCALES } from '@/lib/i18n/locales';
import { useI18n } from './I18nProvider';

export type TrackDraft = { lang: string; kind: 'translation' | 'sing'; title: string; text: string; rights: 'pd' | 'own' | 'licensed'; attest: boolean };
export const emptyTrack = (lang: string): TrackDraft => ({ lang, kind: 'translation', title: '', text: '', rights: 'own', attest: false });

export default function TrackEditor({ idx, value, onChange, onRemove, originalLang, lineCount }: {
  idx: number; value: TrackDraft; onChange: (v: TrackDraft) => void; onRemove?: () => void; originalLang: string; lineCount?: number;
}) {
  const { t } = useI18n();
  const set = (p: Partial<TrackDraft>) => onChange({ ...value, ...p });
  const id = (s: string) => `tr${idx}-${s}`;
  const lines = value.text.split('\n').filter(l => l.trim()).length;
  return (
    <fieldset className="track-card">
      <legend className="eyebrow">{t('upload.track.n', { n: idx + 1 })}</legend>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label htmlFor={id('lang')} style={{ flex: '1 1 160px' }}>{t('upload.track.lang')}
          <select id={id('lang')} value={value.lang} onChange={e => set({ lang: e.target.value })}>
            {LOCALES.filter(l => l !== originalLang).map(l => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
          </select>
        </label>
        <label htmlFor={id('title')} style={{ flex: '2 1 200px' }}>{t('upload.track.title')}
          <input id={id('title')} value={value.title} onChange={e => set({ title: e.target.value })} lang={value.lang} />
        </label>
        {onRemove && <button type="button" onClick={onRemove}>{t('common.remove')}</button>}
      </div>
      <div className="row" role="radiogroup" aria-label={t('upload.track.kind')}>
        <label className="radio" style={{ flex: '1 1 220px' }}><input type="radio" checked={value.kind === 'translation'} onChange={() => set({ kind: 'translation' })} />
          <span><b>{t('upload.track.translation')}</b><small>{t('upload.track.translationHelp')}</small></span></label>
        <label className="radio" style={{ flex: '1 1 220px' }}><input type="radio" checked={value.kind === 'sing'} onChange={() => set({ kind: 'sing' })} />
          <span><b>{t('upload.track.sing')}</b><small>{t('upload.track.singHelp')}</small></span></label>
      </div>
      <label htmlFor={id('text')}>
        <span>{t('upload.track.text')}{lineCount ? <> · <span className={lines === lineCount || value.kind === 'sing' ? 'note' : 'err'}>{t('upload.track.lines', { got: lines, want: lineCount })}</span></> : null}</span>
        <textarea id={id('text')} value={value.text} onChange={e => set({ text: e.target.value })} lang={value.lang} spellCheck={false}
          placeholder={value.kind === 'translation' ? t('upload.track.translationPh') : t('upload.track.singPh')} />
      </label>
      <p className="note">{t('upload.track.rubyHelp')}</p>
      <label htmlFor={id('rights')}>{t('upload.track.rights')}
        <select id={id('rights')} value={value.rights} onChange={e => set({ rights: e.target.value as TrackDraft['rights'] })}>
          <option value="own">{t('upload.track.rights.own')}</option>
          <option value="pd">{t('upload.track.rights.pd')}</option>
          <option value="licensed">{t('upload.track.rights.licensed')}</option>
        </select>
      </label>
      {value.rights === 'licensed' && <p className="banner">{t('upload.track.licensedBlocked')}</p>}
      <label className="check"><input type="checkbox" checked={value.attest} onChange={e => set({ attest: e.target.checked })} /> {t('upload.track.attest')}</label>
    </fieldset>
  );
}
