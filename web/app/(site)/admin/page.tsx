import Link from 'next/link';
import AdminPanel from '@/components/AdminPanel';
import { paypalEnabled, stripeEnabled } from '@/lib/config';
import { monthOf } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const metadata = { title: '운영자 정산 · 찬양방', robots: { index: false } };

// Not in the nav. Every action here is also checked server-side with ADMIN_TOKEN.
export default function AdminPage() {
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <Link href="/creators" className="note" style={{ textDecoration: 'none' }}>← 크리에이터 정산</Link>
        <h1>운영자 정산 도구</h1>
        <p className="lede">매달 한 번, 순서대로 실행합니다. 월 마감은 같은 달에 두 번 할 수 없고, 지급은 미리보기로 금액을 확인한 뒤 실행하세요.</p>
      </div>
      <div style={{ maxWidth: 640 }}>
        <AdminPanel month={monthOf()} live={{ stripe: stripeEnabled(), paypal: paypalEnabled() }} />
      </div>
    </>
  );
}
