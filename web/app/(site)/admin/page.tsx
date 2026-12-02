import Link from 'next/link';
import AdminPanel from '@/components/AdminPanel';
import ReportsQueue from '@/components/ReportsQueue';
import { paypalEnabled, stripeEnabled } from '@/lib/config';
import { getI18n } from '@/lib/i18n/server';
import { monthOf } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t('admin.title')} · ${t('brand')}`, robots: { index: false } };
}

// Not in the nav. Every action here is also checked server-side with ADMIN_TOKEN.
export default async function AdminPage() {
  const { t } = await getI18n();
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <Link href="/creators" className="note" style={{ textDecoration: 'none' }}>← {t('nav.creators')}</Link>
        <h1>{t('admin.title')}</h1>
        <p className="lede">{t('admin.lede')}</p>
      </div>
      <div style={{ maxWidth: 640 }}>
        <AdminPanel month={monthOf()} live={{ stripe: stripeEnabled(), paypal: paypalEnabled() }} />
      </div>
      <div style={{ maxWidth: 760 }}><ReportsQueue /></div>
    </>
  );
}
