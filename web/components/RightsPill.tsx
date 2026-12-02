export default function RightsPill({ rights }: { rights: string }) {
  if (rights === 'pd') return <span className="pill">퍼블릭 도메인 편곡</span>;
  if (rights === 'original') return <span className="pill orig">자작곡</span>;
  return <span className="pill muted">확인 필요</span>;
}
