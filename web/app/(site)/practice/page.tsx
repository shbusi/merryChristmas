// Practice record: streak, minutes this month, and how each song's pitch accuracy is improving.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser, hasPlus } from '@/lib/auth';
import { getI18n } from '@/lib/i18n/server';
import { summarize } from '@/lib/practice';
import { getSong, practiceOf } from '@/lib/store';
import { titleIn } from '@/lib/tracks';

export const dynamic = 'force-dynamic';
const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

export default async function PracticePage() {
  const user = await currentUser();
  if (!user) redirect('/signin?next=/practice');
  const { t, locale } = await getI18n();
  const s = summarize(practiceOf(user.id), new Date().toISOString().slice(0, 10));
  const plus = hasPlus(user);
  const min = (sec: number) => Math.round(sec / 60);
  const peak = Math.max(60, ...s.last14.map(d => d.seconds));
  const songs = s.songs.map(x => ({ ...x, song: getSong(x.songId) })).filter(x => x.song);
  return (
    <>
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow gold">Plus</span>
          <h1>{t('prac.title')}</h1>
          <p className="lede">{t('prac.lede')}</p>
        </div>
      </div>
      <div className="stat-row">
        <div className="stat"><b className="num">{s.streak}</b><span>{t('prac.streak')}</span></div>
        <div className="stat"><b className="num">{min(s.thisMonthSec)}</b><span>{t('prac.thisMonth')}</span></div>
        <div className="stat"><b className="num">{min(s.lastMonthSec)}</b><span>{t('prac.lastMonth')}</span></div>
        <div className="stat"><b className="num">{s.days}</b><span>{t('prac.days')}</span></div>
      </div>
      {s.days === 0 ? <p className="banner">{t('prac.none')} <Link href="/">{t('nav.sing')} →</Link></p> : !plus ? (
        <section className="panel">
          <h2>{t('prac.locked.title')}</h2>
          <p className="note">{t('prac.locked.body', { n: songs.length })}</p>
          <div><Link className="btn primary" href="/pricing">{t('prac.locked.cta')}</Link></div>
        </section>
      ) : (
        <>
          <section className="panel">
            <h2>{t('prac.last14')}</h2>
            <table className="sr-only">
              <caption>{t('prac.last14')}</caption>
              <thead><tr><th>{t('prac.col.day')}</th><th>{t('prac.col.min')}</th></tr></thead>
              <tbody>{s.last14.map(d => <tr key={d.day}><td>{d.day}</td><td>{min(d.seconds)}</td></tr>)}</tbody>
            </table>
            <div className="bars" aria-hidden="true">
              {s.last14.map(d => (
                <div key={d.day} className="bar-col" title={`${d.day} · ${min(d.seconds)}`}>
                  <span className="pbar" style={{ height: `${Math.max(d.seconds ? 6 : 2, (d.seconds / peak) * 100)}%`, opacity: d.seconds ? 1 : 0.25 }} />
                  <span className="bar-day num">{Number(d.day.slice(8))}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="panel">
            <h2>{t('prac.songs')}</h2>
            <p className="note">{t('prac.songs.help')}</p>
            <div className="table-wrap">
              <table className="prac-table">
                <thead><tr><th>{t('prac.col.song')}</th><th>{t('prac.col.min')}</th><th>{t('prac.col.avg')}</th><th>{t('prac.col.best')}</th><th>{t('prac.col.trend')}</th></tr></thead>
                <tbody>
                  {songs.map(x => {
                    const d = x.recent !== null && x.earlier !== null ? Math.round((x.recent - x.earlier) * 100) : null;
                    return (
                      <tr key={x.songId}>
                        <td><Link href={`/sing/${x.songId}`}>{titleIn(x.song!, locale)}</Link></td>
                        <td className="num">{Math.max(1, min(x.seconds))}</td>
                        <td className="num">{pct(x.avg)}</td>
                        <td className="num">{pct(x.best)}</td>
                        <td className="num">{d === null ? '–' : <span className={d >= 0 ? 'up' : 'down'}>{d >= 0 ? `▲ +${d}` : `▼ ${d}`}</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
