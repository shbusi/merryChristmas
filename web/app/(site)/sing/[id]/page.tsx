import Link from 'next/link';
import Cover from '@/components/Cover';
import SongLinks from '@/components/SongLinks';
import { hostOf, withAffiliate } from '@/lib/links';
import { notFound } from 'next/navigation';
import Player from '@/components/Player';
import TipPanel from '@/components/TipPanel';
import RightsPill from '@/components/RightsPill';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { creatorLabel } from '@/lib/display';
import { getI18n } from '@/lib/i18n/server';
import { canHost, currentUser, isAdminUser } from '@/lib/auth';
import { getCreator, getSong } from '@/lib/store';
import { titleIn } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

export default async function SingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tip?: string }> }) {
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') notFound();
  const { tip } = await searchParams;
  const { t, locale } = await getI18n();
  const user = await currentUser();
  const c = creatorLabel(song.creatorName);
  const local = titleIn(song, locale);
  const canEdit = !!user && (isAdminUser(user) || getCreator(song.creatorId)?.ownerId === user.id);
  const links = (song.links ?? []).map(l => {
    const a = withAffiliate(l.url, process.env.AFFILIATE_AMAZON_TAG);
    return { id: l.id, kind: l.kind, title: l.title, url: a.url, host: hostOf(l.url), paid: a.affiliate || !!l.sponsored };
  });
  return (
    <>
      <div className="song-head">
        <Cover id={song.id} className="thumb" />
        <div className="stack" style={{ gap: 4 }}>
          <Link href="/" className="note" style={{ textDecoration: 'none' }}>{t('sing.back')}</Link>
          <div className="row"><h1 lang={local === song.title ? song.lang : locale}>{local}</h1><RightsPill rights={song.rights} /></div>
          <p className="note">
            {local !== song.title && <span lang={song.lang}>{song.title} · </span>}
            {c.name}{c.example && <> <span className="pill muted">{t('common.example')}</span></>}
            {song.source ? ` · ${song.source}` : ''}
          </p>
        </div>
      </div>
      {tip === 'success' && <p className="banner" role="status">{t('sing.tipThanks')}</p>}
      <div className="player">
        <Player song={{
          id: song.id, title: local, creatorName: song.creatorName, keys: song.keys, hasGuide: song.hasGuide,
          lyrics: song.lyrics, durationSec: song.durationSec, lang: song.lang, tracks: song.tracks ?? [],
          melody: song.melody ?? [], doPc: song.doPc ?? 0, parts: song.parts ?? {},
        }} host={{ signedIn: !!user, canHost: canHost(user) }} />
        <TipPanel
          songId={song.id}
          creatorName={song.creatorName}
          stripe={stripeEnabled()}
          paypalClientId={paypalEnabled() ? config.paypal.clientId! : null}
        />
      </div>
      <SongLinks songId={song.id} links={links} canEdit={canEdit} isAdmin={isAdminUser(user)} />
      <p className="note">
        {t('sing.addTrackPrompt')} <Link href={`/studio/track/${song.id}`}>{t('sing.addTrack')}</Link>
      </p>
    </>
  );
}
