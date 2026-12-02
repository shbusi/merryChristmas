import Link from 'next/link';
import { notFound } from 'next/navigation';
import Watch from '@/components/Watch';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { getI18n } from '@/lib/i18n/server';
import { canWatch, publicRoom } from '@/lib/live/rooms';
import { getRoom } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const room = getRoom((await params).id);
  const { t } = await getI18n();
  // invite-only titles stay private
  return { title: room && room.visibility === 'public' ? `${room.title} · ${t('brand')}` : t('brand'), robots: room?.visibility === 'invite' ? { index: false } : undefined };
}

export default async function WatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string }> }) {
  const room = getRoom((await params).id);
  if (!room) notFound();
  const { k } = await searchParams;
  const { t } = await getI18n();
  if (!canWatch(room, k)) {
    return (
      <div className="panel" style={{ maxWidth: 560 }}>
        <h1>{t('watch.inviteOnly')}</h1>
        <p className="lede">{t('watch.inviteHelp')}</p>
        <Link href="/">{t('sing.back')}</Link>
      </div>
    );
  }
  return <Watch room={publicRoom(room)} inviteKey={room.visibility === 'invite' ? k ?? null : null}
    payments={{ stripe: stripeEnabled(), paypalClientId: paypalEnabled() ? config.paypal.clientId! : null }} />;
}
