'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

type Status = { id: string; status: 'processing' | 'ready' | 'failed'; error?: string } | null;

export default function UploadForm() {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Status>(null);

  useEffect(() => {
    if (!job || job.status !== 'processing') return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/songs/${job.id}`);
      if (r.ok) { const j = await r.json(); if (j.status !== 'processing') setJob({ id: job.id, status: j.status, error: j.error }) }
    }, 2000);
    return () => clearInterval(t);
  }, [job]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await fetch('/api/upload', { method: 'POST', body: new FormData(e.currentTarget) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setJob({ id: j.id, status: 'processing' });
    } catch (x) {
      setErr(x instanceof Error ? x.message : '업로드하지 못했습니다.');
    } finally { setBusy(false) }
  }

  return (
    <form className="panel" onSubmit={submit} noValidate>
      <label htmlFor="title">곡 제목<input id="title" name="title" required placeholder="예: 내 영혼의 노래" /></label>
      <label htmlFor="creatorName">크리에이터 이름<input id="creatorName" name="creatorName" required placeholder="예: 박찬양 (LA 새생명교회 반주자)" /></label>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
        <legend className="eyebrow" style={{ marginBottom: 8 }}>저작권 유형</legend>
        <label className="radio"><input type="radio" name="rights" value="pd" defaultChecked /><span><b>퍼블릭 도메인 곡의 편곡</b><small>미국에서 1930년 이전에 출판된 찬송가와 캐럴 등</small></span></label>
        <label className="radio"><input type="radio" name="rights" value="original" /><span><b>내 자작곡</b><small>작사와 작곡 모두 본인 소유 (공동 작곡자는 동의 필요)</small></span></label>
        <label className="radio"><input type="radio" name="rights" value="licensed" /><span><b>기존 CCM 곡</b><small>퍼블리셔 라이선스 계약 전까지 업로드가 막혀 있습니다</small></span></label>
      </fieldset>
      <label htmlFor="source">원곡 출처 / 메모<input id="source" name="source" placeholder="예: 1872년 출판, 작곡 Philip Bliss" /></label>
      <label htmlFor="mr">MR 오디오 (mp3, wav, m4a 등 · 50MB 이하)<input id="mr" name="mr" type="file" accept="audio/*" required /></label>
      <label htmlFor="guide">가이드 멜로디 (선택 · MR과 같은 길이)<input id="guide" name="guide" type="file" accept="audio/*" /></label>
      <label htmlFor="lrc">가사 (LRC)<textarea id="lrc" name="lrc" required spellCheck={false} placeholder={'[00:04.00]주 은혜 놀라워\n[00:08.50]나 같은 죄인 살리신'} /></label>
      <label className="check"><input type="checkbox" name="attest" /> 이 곡을 올릴 권리가 저에게 있음을 확인합니다. 허위로 올린 경우 DMCA 신고에 따라 삭제되고 수익이 회수될 수 있습니다.</label>
      {err && <p className="err" role="alert">{err}</p>}
      {job?.status === 'processing' && <p className="note" role="status">업로드 완료. 키 13개를 만드는 중입니다 (보통 30초~2분)…</p>}
      {job?.status === 'ready' && <p className="ok" role="status">게시되었습니다. <Link href={`/sing/${job.id}`}>바로 불러보기</Link></p>}
      {job?.status === 'failed' && <p className="err" role="alert">처리에 실패했습니다: {job.error}</p>}
      <div><button type="submit" className="primary" disabled={busy || job?.status === 'processing'}>{busy ? '올리는 중…' : '게시하기'}</button></div>
    </form>
  );
}
