import { redirect } from 'next/navigation';
import SignInForm from '@/components/SignInForm';
import { currentUser, safeNext } from '@/lib/auth';
import { getI18n } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const q = await searchParams;
  const next = safeNext(q.next);
  if (await currentUser()) redirect(next);
  const { t } = await getI18n();
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1>{t('auth.title')}</h1>
        <p className="lede">{t('auth.lede')}</p>
      </div>
      {q.expired && <p className="banner" role="status">{t('auth.expired')}</p>}
      <SignInForm next={next} />
    </>
  );
}
