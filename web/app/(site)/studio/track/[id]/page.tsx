import Link from 'next/link';
import { notFound } from 'next/navigation';
import AddTrackForm from '@/components/AddTrackForm';
import { getI18n } from '@/lib/i18n/server';
import { currentUser } from '@/lib/auth';

import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { stripRuby } from '@/lib/i18n/ruby';
import { getSong } from '@/lib/store';
import { lineText, titleIn } from '@/lib/tracks';

function SignInFirst({ t, next }: { t: (k: string) => string; next: string }) {
  return <div className="panel" style={{ maxWidth: 560 }}><p>{t('auth.needed')}</p><div><a className="btn primary" href={`/signin?next=${encodeURIComponent(next)}`}>{t('auth.signin')}</a></div></div>;
}

export const dynamic = 'force-dynamic';

export default async function AddTrackPage({ params }: { params: Promise<{ id: string }> }) {
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') notFound();
  const { t, locale } = await getI18n();
  const user = await currentUser();
  const have = [song.lang, ...(song.tracks ?? []).map(x => x.lang)].map(l => (isLocale(l) ? LOCALE_NAMES[l] : l));
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <Link href={`/sing/${song.id}`} className="note" style={{ textDecoration: 'none' }}>← {titleIn(song, locale)}</Link>
        <h1>{t('addTrack.title')}</h1>
        <p className="lede">{t('addTrack.lede')}</p>
        <p className="note">{t('addTrack.have', { langs: [...new Set(have)].join(', ') })}</p>
      </div>
      <div className="two">
        {user ? <AddTrackForm songId={song.id} originalLang={song.lang} lineCount={song.lyrics.length} defaultBy={user.name} /> : <SignInFirst t={t} next={`/studio/track/${song.id}`} />}
        <div className="panel studio-help">
          <h3>{t('addTrack.original')}</h3>
          <ol className="note" lang={song.lang} style={{ margin: 0, paddingLeft: '1.6em', display: 'grid', gap: 4 }}>
            {song.lyrics.map((l, i) => <li key={i}><span className="num">({l.syllables.length})</span> {stripRuby(lineText(l))}</li>)}
          </ol>
          <p className="note">{t('addTrack.syllableNote')}</p>
        </div>
      </div>
    </>
  );
}
