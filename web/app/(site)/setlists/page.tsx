// Worship orders (콘티) of my church.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { NewSetlist } from '@/components/SetlistEditor';
import { currentUser, hasChurchTools } from '@/lib/auth';
import { getI18n } from '@/lib/i18n/server';
import { getChurch, listSetlists } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function SetlistsPage() {
  const user = await currentUser();
  if (!user) redirect('/signin?next=/setlists');
  const { t } = await getI18n();
  const church = user.churchId ? getChurch(user.churchId) : undefined;
  const lists = church ? listSetlists(church.id) : [];
  const can = hasChurchTools(user);
  return (
    <>
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow gold">{church?.name ?? t('pricing.church.name')}</span>
          <h1>{t('set.title')}</h1>
          <p className="lede">{t('set.lede')}</p>
        </div>
      </div>
      {!church ? <p className="banner">{t('err.church.needed')} <Link href="/account">{t('account.title')} →</Link></p> : (
        <>
          {can ? <section className="panel"><h2>{t('set.new')}</h2><NewSetlist /></section>
            : <p className="banner">{t('set.needPlan')} <Link href="/pricing">{t('nav.pricing')} →</Link></p>}
          <section className="panel">
            <h2>{t('set.list')}</h2>
            {lists.length === 0 ? <p className="note">{t('set.none')}</p> : (
              <ul className="room-list">
                {lists.map(s => <li key={s.id}><span className="note num">{s.date ?? s.updatedAt.slice(0, 10)}</span> · <Link href={`/setlists/${s.id}`}><b>{s.title}</b></Link> <span className="note">{t('set.count', { n: s.items.length })}</span></li>)}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
