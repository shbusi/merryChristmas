import Link from 'next/link';
import { notFound } from 'next/navigation';
import AddTrackForm from '@/components/AddTrackForm';
import { getI18n } from '@/lib/i18n/server';
import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { stripRuby } from '@/lib/i18n/ruby';
import { getSong } from '@/lib/store';
import { lineText, titleIn } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

export default async function AddTrackPage({ params }: { params: Promise<{ id: string }> }) {
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') notFound();
  const { t, locale } = await getI18n();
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
        <AddTrackForm songId={song.id} originalLang={song.lang} lineCount={song.lyrics.length} />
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
