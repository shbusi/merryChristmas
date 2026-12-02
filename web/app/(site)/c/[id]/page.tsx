// Church channel: live now, upcoming services (with countdown on the watch page), and past replays.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CancelRoom, ScheduleForm, When } from '@/components/ChannelForms';
import { canHost, currentUser, isAdminUser } from '@/lib/auth';
import { getI18n } from '@/lib/i18n/server';
import { canModerate } from '@/lib/live/rooms';
import { getChurch, listRooms, type Room } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const c = getChurch((await params).id);
  const { t } = await getI18n();
  return { title: c ? `${c.name} · ${t('brand')}` : t('brand') };
}

export default async function ChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const church = getChurch((await params).id);
  if (!church) notFound();
  const { t } = await getI18n();
  const user = await currentUser();
  const member = !!user && user.churchId === church.id;
  const admin = isAdminUser(user);
  // members see invite-only rooms too (with their key); everyone else sees public ones
  const rooms = listRooms().filter(r => r.churchId === church.id && (r.visibility === 'public' || member || admin));
  const link = (r: Room) => `/watch/${r.id}${r.visibility === 'invite' && r.inviteKey ? `?k=${r.inviteKey}` : ''}`;
  const live = rooms.filter(r => r.status === 'live');
  const upcoming = rooms.filter(r => r.status === 'ready' && r.scheduledAt).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
  const past = rooms.filter(r => r.status === 'ended').slice(0, 20);
  const mod = (r: Room) => canModerate(r, user, admin, church.ownerId);
  const badge = (r: Room) => r.visibility === 'invite' ? <span className="pill muted">{t('room.invite')}</span> : null;

  return (
    <>
      <div className="page-head">
        <div className="stack">
          <span className="eyebrow">{t('channel.eyebrow')}</span>
          <h1>{church.name}</h1>
          <p className="lede">{t('account.church.members', { n: church.memberIds.length })}</p>
        </div>
      </div>

      {member && <p><Link className="btn" href="/setlists">{t('channel.setlists')} →</Link></p>}

      {live.length > 0 && (
        <section className="panel">
          <h2>{t('channel.live')}</h2>
          <ul className="room-list">{live.map(r => <li key={r.id}><span className="live-badge static">{t('live.badge')}</span> <Link href={link(r)}>{r.title}</Link> {badge(r)}</li>)}</ul>
        </section>
      )}

      <section className="panel">
        <h2>{t('channel.upcoming')}</h2>
        {upcoming.length === 0 ? <p className="note">{t('channel.noUpcoming')}</p> : (
          <ul className="room-list">{upcoming.map(r => (
            <li key={r.id}><When at={r.scheduledAt!} /> · <Link href={link(r)}>{r.title}</Link> {badge(r)} {mod(r) && <CancelRoom id={r.id} />}</li>
          ))}</ul>
        )}
        {member && canHost(user) ? (
          <details className="schedule">
            <summary>{t('channel.schedule')}</summary>
            <ScheduleForm />
            <p className="note">{t('channel.scheduleHelp')}</p>
          </details>
        ) : member ? <p className="note">{t('channel.needPlan')} <Link href="/pricing">{t('nav.pricing')} →</Link></p> : null}
      </section>

      <section className="panel">
        <h2>{t('channel.past')}</h2>
        {past.length === 0 ? <p className="note">{t('channel.noPast')}</p> : (
          <ul className="room-list">{past.map(r => <li key={r.id}><When at={r.startedAt ?? r.createdAt} /> · <Link href={link(r)}>{r.title}</Link> {badge(r)}</li>)}</ul>
        )}
      </section>
    </>
  );
}
