import UploadForm from '@/components/UploadForm';

export default function StudioPage() {
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1>크리에이터 스튜디오</h1>
        <p className="lede">반주 MR과 가사를 올리면 서버가 음량을 맞추고 키 13개(−6~+6)를 미리 만들어 둡니다. MVP 단계에서는 퍼블릭 도메인 찬송가 편곡과 본인의 자작곡만 받습니다.</p>
      </div>
      <div className="two">
        <UploadForm />
        <div className="panel studio-help">
          <h3>가사 형식 (LRC)</h3>
          <p className="note">한 줄씩 시작 시간을 적습니다. 음절별 시간까지 적으면 노래방처럼 한 글자씩 채워집니다 (Enhanced LRC).</p>
          <pre className="code">{`[00:04.00]주 은혜 놀라워
[00:08.50]<00:08.50>나 <00:09.00>같은 <00:09.80>죄인 <00:10.60>살리신<00:12.00>`}</pre>
          <p className="note">시간은 MR 파일 처음부터 잰 값입니다. 전주가 8초면 첫 가사는 [00:08.00]부터 시작합니다. 음절 시간이 없는 줄은 다음 줄까지 단어를 고르게 나눠 표시합니다.</p>
          <h3>게시 이후 처리 과정</h3>
          <ol className="note" style={{ margin: 0, paddingLeft: '1.2em', display: 'grid', gap: 4 }}>
            <li>음량 정규화 (−16 LUFS) 후 Rubber Band로 키 13개 렌더링</li>
            <li>음원 저장소(R2 또는 서버)에 업로드</li>
            <li>공개 후 재생 수에 따라 매월 로열티 풀에서 정산</li>
            <li>후원과 로열티는 Stripe 또는 PayPal로 월 1회 지급 ($10 이상)</li>
          </ol>
        </div>
      </div>
    </>
  );
}
