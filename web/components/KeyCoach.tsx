'use client';
// "Find my key": measure the singer's comfortable low and high notes, then recommend a key
// for this song (including singing an octave below / above the written melody).
import { useEffect, useState } from 'react';
import { measureNote } from '@/lib/audio/mic';
import { melodyRange, noteLabel, recommendKey, type Note } from '@/lib/music/notes';
import { useI18n } from './I18nProvider';

type Range = { lo: number; hi: number };
const RANGE_KEY = 'cy:range';
export const readRange = (): Range | null => { try { const r = JSON.parse(localStorage.getItem(RANGE_KEY) ?? 'null'); return r && Number.isFinite(r.lo) && Number.isFinite(r.hi) ? r : null } catch { return null } };

export default function KeyCoach({ melody, keys, getCtx, onApply, currentKey, account, sync }: {
  melody: Note[]; keys: number[]; getCtx: () => AudioContext | null; onApply: (key: number) => void; currentKey: number;
  /** range saved on the account (follows the singer across devices) */ account?: Range | null; sync?: boolean;
}) {
  const { t } = useI18n();
  const [range, setRange] = useState<Range | null>(null);
  const [step, setStep] = useState<'idle' | 'low' | 'high'>('idle');
  const [live, setLive] = useState<number | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => setRange(readRange() ?? account ?? null), [account]);

  const mel = melodyRange(melody);
  const rec = mel && range ? recommendKey(mel, range, keys) : null;
  const name = (m: number) => `${noteLabel(m, 'letter', 0)}${Math.floor(m / 12) - 1}`;

  async function measure() {
    const ctx = getCtx();
    if (!ctx) return;
    setErr('');
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      setStep('low');
      const lo = await measureNote(ctx, 3, 0.2, setLive);
      setStep('high');
      const hi = await measureNote(ctx, 3, 0.8, setLive);
      setStep('idle'); setLive(null);
      if (lo == null || hi == null || hi - lo < 4) { setErr(t('coach.err.short')); return }
      const r = { lo: Math.round(lo), hi: Math.round(hi) };
      setRange(r);
      try { localStorage.setItem(RANGE_KEY, JSON.stringify(r)) } catch { /* private mode */ }
      if (sync) fetch('/api/me/range', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) }).catch(() => {});
    } catch {
      setStep('idle'); setLive(null);
      setErr(t('coach.err.mic'));
    }
  }

  return (
    <div className="coach">
      {step !== 'idle' ? (
        <p className="ok" role="status">
          {step === 'low' ? t('coach.singLow') : t('coach.singHigh')}
          {live != null && <> · <b className="num">{name(Math.round(live))}</b></>}
        </p>
      ) : (
        <div className="row">
          <button type="button" onClick={measure}>{range ? t('coach.remeasure') : t('coach.measure')}</button>
          {range && <span className="note">{t('coach.range', { lo: name(range.lo), hi: name(range.hi) })}</span>}
        </div>
      )}
      {rec && step === 'idle' && (
        <p className="coach-rec">
          {rec.fits ? t('coach.rec', { key: rec.key > 0 ? `+${rec.key}` : rec.key }) : t('coach.recClose', { key: rec.key > 0 ? `+${rec.key}` : rec.key })}
          {rec.octave < 0 && ` ${t('coach.octaveDown')}`}{rec.octave > 0 && ` ${t('coach.octaveUp')}`}
          {rec.key !== currentKey && <> <button type="button" className="primary" onClick={() => onApply(rec.key)}>{t('coach.apply')}</button></>}
        </p>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
