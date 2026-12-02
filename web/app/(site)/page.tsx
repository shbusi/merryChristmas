import Link from 'next/link';
import RightsPill from '@/components/RightsPill';
import { creatorLabel, fmtDuration } from '@/lib/display';
import { getI18n } from '@/lib/i18n/server';
import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { listRooms, listSongs, totalPlays } from '@/lib/store';
import { titleIn } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const { t, locale, num } = await getI18n();
  const songs = listSongs();
  const live = listRooms('live').filter(r => r.visibility === 'public');
  return (
    <>
      <div className="page-head">
        <div className="stack">
          <h1>{t('home.title')}</h1>
          <p className="lede">{t('home.lede')}</p>
        </div>
        <Link href="/studio" className="btn">{t('home.upload')}</Link>
      </div>
      {live.length > 0 && (
        <section className="stack" style={{ gap: 8 }}>
          <h2>{t('home.liveNow')}</h2>
          <div className="songs">
            {live.map(r => (
              <Link key={r.id} href={`/watch/${r.id}`} className="song-card live-card">
                <span className="live-badge static">{t('live.badge')}</span>
                <span className="t">{r.title}</span>
                <span className="go" aria-hidden="true">{t('home.watch')}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {songs.length === 0 ? (
        <div className="empty">{t('home.empty')} <Link href="/studio">{t('nav.studio')}</Link></div>
      ) : (
        <div className="songs">
          {songs.map(s => {
            const c = creatorLabel(s.creatorName);
            const plays = totalPlays(s.id);
            const local = titleIn(s, locale);
            const langs = new Set([s.lang, ...(s.tracks ?? []).map(x => x.lang)]);
            return (
              <Link key={s.id} href={`/sing/${s.id}`} className="song-card">
                <span className="t" lang={local === s.title ? s.lang : locale}>{local}</span>
                {local !== s.title && <span className="note" lang={s.lang}>{s.title}</span>}
                <span className="m">
                  <span>{c.name}</span>
                  {c.example && <span className="pill muted">{t('common.example')}</span>}
                </span>
                <span className="m num">
                  <RightsPill rights={s.rights} />
                  <span>{fmtDuration(s.durationSec)}</span>
                  {langs.size > 1 && <span title={[...langs].map(l => (isLocale(l) ? LOCALE_NAMES[l] : l)).join(', ')}>{t('home.languages', { n: langs.size })}</span>}
                  {plays > 0 && <span>{t('home.plays', { n: num(plays) })}</span>}
                </span>
                <span className="go" aria-hidden="true">{t('home.sing')}</span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
