'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

type Status = { id: string; status: 'processing' | 'ready' | 'failed'; error?: string } | null;

function FileField({ id, name, label, hint, required }: { id: string; name: string; label: string; hint: string; required?: boolean }) {
  const [file, setFile] = useState<string>('');
  return (
    <div className="stack" style={{ gap: 4 }}>
      <span style={{ fontSize: '.85rem', fontWeight: 500, color: 'var(--muted)' }}>{label}</span>
      <label className="file" htmlFor={id}>
        <input id={id} name={name} type="file" accept="audio/*" required={required}
          onChange={e => setFile(e.currentTarget.files?.[0]?.name ?? '')} />
        <span className="btn" aria-hidden="true">{file ? '다른 파일 고르기' : '파일 고르기'}</span>
        <span className="name">{file || hint}</span>
      </label>
    </div>
  );
}

export default function UploadForm() {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<Status>(null);
  const [rights, setRights] = useState('pd');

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

  const blocked = rights === 'licensed';

  return (
    <form className="panel steps-form" onSubmit={submit} noValidate>
      <fieldset>
        <legend><span className="n">1</span>곡 정보</legend>
        <label htmlFor="title">곡 제목<input id="title" name="title" required placeholder="예: 내 영혼의 노래" /></label>
        <label htmlFor="creatorName">크리에이터 이름 (곡 목록과 정산에 표시)<input id="creatorName" name="creatorName" required placeholder="예: 박찬양 (LA 새생명교회 반주자)" /></label>
      </fieldset>
      <hr />
      <fieldset>
        <legend><span className="n">2</span>저작권</legend>
        <label className="radio"><input type="radio" name="rights" value="pd" checked={rights === 'pd'} onChange={() => setRights('pd')} /><span><b>퍼블릭 도메인 곡을 편곡했어요</b><small>미국에서 1930년 이전에 출판된 찬송가와 캐럴 등</small></span></label>
        <label className="radio"><input type="radio" name="rights" value="original" checked={rights === 'original'} onChange={() => setRights('original')} /><span><b>제가 만든 곡이에요</b><small>작사와 작곡 모두 본인 소유 (공동 작곡자는 동의 필요)</small></span></label>
        <label className="radio"><input type="radio" name="rights" value="licensed" checked={rights === 'licensed'} onChange={() => setRights('licensed')} /><span><b>기존 CCM 곡이에요</b><small>퍼블리셔와 라이선스 계약을 맺은 뒤에 열립니다</small></span></label>
        {blocked && <p className="banner">기존 CCM 곡은 아직 올릴 수 없습니다. 같은 곡이라도 퍼블릭 도메인 찬송가를 편곡했거나 직접 만든 곡이라면 위에서 바꿔 선택하세요.</p>}
        <label htmlFor="source">원곡 출처 (선택)<input id="source" name="source" placeholder="예: 1872년 출판, 작곡 Philip Bliss" /></label>
      </fieldset>
      <hr />
      <fieldset disabled={blocked}>
        <legend><span className="n">3</span>음원</legend>
        <FileField id="mr" name="mr" label="반주 MR" hint="mp3, wav, m4a 등 · 50MB 이하" required />
        <FileField id="guide" name="guide" label="가이드 멜로디 (선택)" hint="MR과 길이가 같은 멜로디 트랙" />
      </fieldset>
      <hr />
      <fieldset disabled={blocked}>
        <legend><span className="n">4</span>가사</legend>
        <label htmlFor="lrc">LRC 형식 (오른쪽 예시 참고)<textarea id="lrc" name="lrc" required spellCheck={false} placeholder={'[00:04.00]주 은혜 놀라워\n[00:08.50]나 같은 죄인 살리신'} /></label>
        <label className="check"><input type="checkbox" name="attest" /> 이 곡을 올릴 권리가 저에게 있습니다. 사실과 다르면 신고에 따라 곡이 내려가고 수익이 회수될 수 있습니다.</label>
      </fieldset>
      {err && <p className="err" role="alert">{err}</p>}
      {job?.status === 'processing' && <p className="note" role="status">올리기 완료. 키 13개를 만드는 중입니다. 보통 30초에서 2분 걸립니다…</p>}
      {job?.status === 'ready' && <p className="ok" role="status">게시되었습니다. <Link href={`/sing/${job.id}`}>바로 불러보기 →</Link></p>}
      {job?.status === 'failed' && <p className="err" role="alert">처리하지 못했습니다: {job.error} 파일을 확인하고 다시 올려 주세요.</p>}
      <div><button type="submit" className="primary" disabled={busy || blocked || job?.status === 'processing'}>{busy ? '올리는 중…' : '게시하기'}</button></div>
    </form>
  );
}
