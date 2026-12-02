import Link from 'next/link';
import { notFound } from 'next/navigation';
import Player from '@/components/Player';
import TipPanel from '@/components/TipPanel';
import RightsPill from '@/components/RightsPill';
import { config, paypalEnabled, stripeEnabled } from '@/lib/config';
import { creatorLabel } from '@/lib/display';
import { getSong } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function SingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tip?: string }> }) {
  const song = getSong((await params).id);
  if (!song || song.status !== 'ready') notFound();
  const { tip } = await searchParams;
  const c = creatorLabel(song.creatorName);
  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <Link href="/" className="note" style={{ textDecoration: 'none' }}>← 곡 목록</Link>
        <div className="row"><h1>{song.title}</h1><RightsPill rights={song.rights} /></div>
        <p className="note">
          {c.name}{c.example && <> <span className="pill muted">예시</span></>}
          {song.source ? ` · ${song.source}` : ''}
        </p>
      </div>
      {tip === 'success' && <p className="banner" role="status">후원해 주셔서 감사합니다. 결제가 확인되면 크리에이터 정산에 반영됩니다.</p>}
      <div className="player">
        <Player song={{ id: song.id, title: song.title, creatorName: song.creatorName, keys: song.keys, hasGuide: song.hasGuide, lyrics: song.lyrics, durationSec: song.durationSec }} />
        <TipPanel
          songId={song.id}
          creatorName={song.creatorName}
          stripe={stripeEnabled()}
          paypalClientId={paypalEnabled() ? config.paypal.clientId! : null}
        />
      </div>
    </>
  );
}
