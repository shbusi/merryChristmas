import Link from 'next/link';
import RightsPill from '@/components/RightsPill';
import { creatorLabel, fmtDuration } from '@/lib/display';
import { listSongs, totalPlays } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default function Home() {
  const songs = listSongs();
  return (
    <>
      <div className="page-head">
        <div className="stack">
          <h1>함께 부르는 찬양 노래방</h1>
          <p className="lede">반주자와 작곡가가 올린 MR로 찬양하세요. 키는 인도자 음역에 맞게 바로 바뀌고, 가사는 반주에 맞춰 한 음절씩 채워집니다.</p>
        </div>
        <Link href="/studio" className="btn">＋ 내 반주 올리기</Link>
      </div>
      {songs.length === 0 ? (
        <div className="empty">
          아직 올라온 곡이 없습니다. <Link href="/studio">크리에이터 스튜디오</Link>에서 첫 곡을 올리거나, 개발 환경이라면 <code>npm run media:demo</code>로 데모 곡을 만드세요.
        </div>
      ) : (
        <div className="songs">
          {songs.map(s => {
            const c = creatorLabel(s.creatorName);
            const plays = totalPlays(s.id);
            return (
              <Link key={s.id} href={`/sing/${s.id}`} className="song-card">
                <span className="t">{s.title}</span>
                <span className="m">
                  <span>{c.name}</span>
                  {c.example && <span className="pill muted">예시</span>}
                </span>
                <span className="m num">
                  <RightsPill rights={s.rights} />
                  <span>{fmtDuration(s.durationSec)}</span>
                  {s.hasGuide && <span>가이드 포함</span>}
                  {plays > 0 && <span>{plays.toLocaleString()}회 불림</span>}
                </span>
                <span className="go" aria-hidden="true">부르기 →</span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
