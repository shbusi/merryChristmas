import Link from 'next/link';
import { IconCoins, IconGlobe, IconKey, IconPlay } from '@/components/Icons';
import RightsPill from '@/components/RightsPill';
import SongFilter from '@/components/SongFilter';
import { creatorLabel, fmtDuration } from '@/lib/display';
import { getI18n } from '@/lib/i18n/server';
import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { listRooms, listSongs, totalPlays } from '@/lib/store';
import { titleIn } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const { t, locale, num } = await getI18n();
  const songs = listSongs();
  const feat = songs[0];
  const live = listRooms('live').filter(r => r.visibility === 'public');
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow gold">{t('home.eyebrow')}</span>
          <h1>{t('home.title')}</h1>
          <p className="lede">{t('home.lede')}</p>
          <div className="row">
            {feat && <Link href={`/sing/${feat.id}`} className="btn primary big"><IconPlay />{t('home.cta')}</Link>}
            <Link href="/studio" className="btn big ghost">{t('home.upload')}</Link>
          </div>
        </div>
        {feat && (
          <Link href={`/sing/${feat.id}`} className="hero-stage" aria-label={titleIn(feat, locale)}>
            <span className="hero-now"><span className="eq" aria-hidden="true"><i /><i /><i /><i /></span>{titleIn(feat, locale)}</span>
            <span className="hero-lines" aria-hidden="true" lang={feat.lang}>
              {feat.lyrics.slice(0, 2).map((l, i) => {
                const text = l.syllables.map(x => x.text + (x.space ? ' ' : '')).join('').replace(/\{([^|}]*)\|[^}]*\}/g, '$1');
                return <span key={i} className={i === 0 ? 'sweep' : 'dim'} data-text={text}>{text}</span>;
              })}
            </span>
          </Link>
        )}
      </section>

      <section className="feats" aria-label={t('home.featsAria')}>
        <div className="feat-tile"><span className="ic"><IconKey /></span><b>{t('home.feat.key.t')}</b><p>{t('home.feat.key.d')}</p></div>
        <div className="feat-tile"><span className="ic"><IconGlobe /></span><b>{t('home.feat.lang.t')}</b><p>{t('home.feat.lang.d')}</p></div>
        <div className="feat-tile"><span className="ic"><IconCoins /></span><b>{t('home.feat.earn.t')}</b><p>{t('home.feat.earn.d')}</p></div>
      </section>

      {live.length > 0 && (
        <section className="stack">
          <h2 className="sec">{t('home.liveNow')}</h2>
          <div className="songs">
            {live.map(r => (
              <Link key={r.id} href={`/watch/${r.id}`} className="song-card live-card">
                <span className="card-top"><span className="live-badge static">{t('live.badge')}</span><span className="playdot" aria-hidden="true"><IconPlay /></span></span>
                <span className="t">{r.title}</span>
                <span className="m">{t('home.watch')}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {songs.length > 0 && <h2 className="sec">{t('home.songs')}</h2>}
      {songs.length > 8 && <SongFilter total={songs.length} />}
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
              <Link key={s.id} href={`/sing/${s.id}`} className="song-card" data-q={[local, s.title, ...Object.values(s.titles ?? {}), c.name].join(' ').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’!?,.]/g, '')}>
                <span className="card-top"><span className="dur num">{fmtDuration(s.durationSec)}</span><span className="playdot" aria-hidden="true"><IconPlay /></span></span>
                <span className="t" lang={local === s.title ? s.lang : locale}>{local}</span>
                <span className="m">
                  {local !== s.title && <span lang={s.lang}>{s.title} ·</span>}
                  <span>{c.name}</span>
                  {c.example && <span className="pill muted">{t('common.example')}</span>}
                </span>
                <span className="m num">
                  <RightsPill rights={s.rights} />
                  {langs.size > 1 && <span title={[...langs].map(l => (isLocale(l) ? LOCALE_NAMES[l] : l)).join(', ')}>{t('home.languages', { n: langs.size })}</span>}
                  {plays > 0 && <span>{t('home.plays', { n: num(plays) })}</span>}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
