import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChurchForms, CopyLine, ProfileForm, SignOutButton } from '@/components/AccountForms';
import { canHost, currentUser, hasChurchPlan, isAdminUser } from '@/lib/auth';
import { config } from '@/lib/config';
import { getI18n } from '@/lib/i18n/server';
import { activeSubscriptionsFor, getChurch, getCreator } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ join?: string }> }) {
  const user = await currentUser();
  const { join } = await searchParams;
  if (!user) redirect(`/signin?next=${encodeURIComponent(join ? `/account?join=${join}` : '/account')}`);
  const { t } = await getI18n();
  const church = user.churchId ? getChurch(user.churchId) : undefined;
  const creator = user.creatorId ? getCreator(user.creatorId) : undefined;
  const subs = [...activeSubscriptionsFor('user', user.id), ...(church ? activeSubscriptionsFor('church', church.id) : [])];
  return (
    <>
      <div className="page-head">
        <div className="stack">
          <h1>{t('account.title')}</h1>
          <p className="lede">{user.email}{isAdminUser(user) && <> · <span className="pill">{t('account.admin')}</span></>}</p>
        </div>
        <SignOutButton />
      </div>

      <section className="panel">
        <h2>{t('account.profile')}</h2>
        <ProfileForm name={user.name} />
        <p className="note">{creator ? t('account.creatorYes', { name: creator.name }) : t('account.creatorNo')} {creator ? <Link href="/creators">{t('account.toPayouts')}</Link> : <Link href="/studio">{t('home.upload')}</Link>}</p>
      </section>

      <section className="panel">
        <h2>{t('account.tools')}</h2>
        <div className="row">
          <Link className="btn" href="/practice">{t('account.tools.practice')}</Link>
          {user.churchId && <Link className="btn" href="/setlists">{t('account.tools.setlists')}</Link>}
        </div>
      </section>

      <section className="panel">
        <h2>{t('account.church')}</h2>
        {church ? (
          <>
            <p><Link href={`/c/${church.id}`}><b>{church.name}</b></Link> · {church.ownerId === user.id ? t('account.church.owner') : t('account.church.member')} · {t('account.church.members', { n: church.memberIds.length })}</p>
            {church.ownerId === user.id && (
              <div className="stack" style={{ gap: 4 }}>
                <span className="eyebrow">{t('account.church.inviteLink')}</span>
                <CopyLine value={`${config.appUrl}/account?join=${church.inviteCode}`} label={t('account.church.inviteLink')} />
              </div>
            )}
            <p><Link href={`/c/${church.id}`}>{t('account.church.channel')} →</Link></p>
            <p className="note">{hasChurchPlan(user) ? t('account.church.planOn') : <>{t('account.church.planOff')} <Link href="/pricing">{t('nav.pricing')} →</Link></>}</p>
          </>
        ) : <ChurchForms joinCode={join} />}
      </section>

      <section className="panel">
        <h2>{t('account.subs')}</h2>
        {subs.length === 0 ? <p className="note">{t('account.subs.none')} <Link href="/pricing">{t('nav.pricing')} →</Link></p> : (
          <ul className="feat">{subs.map(s => <li key={s.id}>{t(`pricing.${s.plan}.name`)} · {s.provider}{s.externalId.startsWith('demo_') ? ` (${t('common.demo')})` : ''}</li>)}</ul>
        )}
        <p className="note">{canHost(user) ? t('account.canHost') : t('account.cannotHost')}</p>
      </section>
    </>
  );
}
