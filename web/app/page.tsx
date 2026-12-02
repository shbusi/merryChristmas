import Link from 'next/link';
import RightsPill from '@/components/RightsPill';
import { listSongs, totalPlays } from '@/lib/store';

export const dynamic = 'force-dynamic';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function Home() {
  const songs = listSongs();
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1>함께 부르는 찬양 노래방</h1>
        <p className="lede">반주자와 작곡가가 올린 MR로 찬양하세요. 키는 인도자 음역에 맞게 ±6까지 바로 바뀌고, 가사는 음절 단위로 반주에 맞춰 표시됩니다.</p>
      </div>
      {songs.length === 0 ? (
        <div className="panel">
          <h3>아직 곡이 없습니다</h3>
          <p className="note">데모 곡을 만들려면 <code>npm run media:demo</code>를 실행하거나, <Link href="/studio">크리에이터 스튜디오</Link>에서 첫 곡을 올리세요.</p>
        </div>
      ) : (
        <div className="songs">
          {songs.map(s => (
            <Link key={s.id} href={`/sing/${s.id}`} className="song-card">
              <span className="t">{s.title}</span>
              <span className="m"><RightsPill rights={s.rights} /><span>{s.creatorName}</span></span>
              <span className="m num"><span>{fmt(s.durationSec)}</span><span>키 {s.keys.length}개</span><span>▶ {totalPlays(s.id).toLocaleString()}</span>{s.hasGuide && <span>가이드 멜로디</span>}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
