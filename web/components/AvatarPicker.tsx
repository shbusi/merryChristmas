'use client';
// Choose and customise the character shown instead of the singer's face.
import { useEffect, useRef } from 'react';
import { drawAvatar, HAIRS, REST, ROBES, SKINS, type AvatarKind, type AvatarLook } from '@/lib/avatar/draw';
import { useI18n } from './I18nProvider';

function Thumb({ look }: { look: AvatarLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    drawAvatar(ctx, c.width / 2, c.height * 0.42, c.height * 0.48, look, { ...REST, smile: 0.6 });
  }, [look]);
  return <canvas ref={ref} width={96} height={96} aria-hidden="true" />;
}

function Swatches({ label, colors, value, onChange }: { label: string; colors: string[]; value: number; onChange: (i: number) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      <span className="note">{label}</span>
      {colors.map((c, i) => (
        <button key={c} type="button" role="radio" aria-checked={value === i} aria-label={`${label} ${i + 1}`}
          className="swatch" style={{ background: c }} onClick={() => onChange(i)} />
      ))}
    </div>
  );
}

export default function AvatarPicker({ look, onChange, disabled }: { look: AvatarLook; onChange: (l: AvatarLook) => void; disabled?: boolean }) {
  const { t } = useI18n();
  const set = (p: Partial<AvatarLook>) => onChange({ ...look, ...p });
  const kinds: AvatarKind[] = ['choir', 'lamb', 'dove'];
  return (
    <fieldset className="avatar-picker" disabled={disabled}>
      <div className="row" role="radiogroup" aria-label={t('avatar.kind')}>
        {kinds.map(k => (
          <button key={k} type="button" role="radio" aria-checked={look.kind === k} className="avatar-kind" onClick={() => set({ kind: k })}>
            <Thumb look={{ ...look, kind: k }} />
            <span>{t(`avatar.kind.${k}`)}</span>
          </button>
        ))}
      </div>
      {look.kind === 'choir' && (
        <>
          <Swatches label={t('avatar.skin')} colors={SKINS} value={look.skin} onChange={i => set({ skin: i })} />
          <div className="row" role="radiogroup" aria-label={t('avatar.hair')}>
            <span className="note">{t('avatar.hair')}</span>
            {(['short', 'long', 'bun', 'curly'] as const).map(h => (
              <button key={h} type="button" role="radio" aria-checked={look.hair === h} onClick={() => set({ hair: h })}>{t(`avatar.hair.${h}`)}</button>
            ))}
          </div>
          <Swatches label={t('avatar.hairColor')} colors={HAIRS} value={look.hairColor} onChange={i => set({ hairColor: i })} />
        </>
      )}
      <Swatches label={look.kind === 'choir' ? t('avatar.robe') : t('avatar.scarf')} colors={ROBES} value={look.robe} onChange={i => set({ robe: i })} />
    </fieldset>
  );
}
