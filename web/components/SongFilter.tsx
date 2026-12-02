'use client';
// Filter the song cards already on the page (each carries its searchable text in data-q).
import { useState } from 'react';
import { useI18n } from './I18nProvider';

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ'’!?,.]/g, '');

export default function SongFilter({ total }: { total: number }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(total);
  function filter(q: string) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    let n = 0;
    document.querySelectorAll<HTMLElement>('.songs [data-q]').forEach(el => {
      const hit = words.every(w => el.dataset.q!.includes(w));
      el.hidden = !hit;
      if (hit) n++;
    });
    setShown(n);
  }
  return (
    <div className="song-filter">
      <input type="search" aria-label={t('home.search')} placeholder={t('home.search')} onChange={e => filter(e.target.value)} />
      <span className="note num" role="status">{shown === 0 ? t('home.search.none') : t('home.search.count', { n: shown })}</span>
    </div>
  );
}
