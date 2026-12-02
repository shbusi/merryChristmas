import Nav from '@/components/Nav';
import LangSwitcher from '@/components/LangSwitcher';
import { getI18n } from '@/lib/i18n/server';
import { currentUser } from '@/lib/auth';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getI18n();
  const user = await currentUser();
  return (
    <>
      <header className="top">
        <div className="wrap bar">
          <a className="brand" href="/">{t('brand')}</a>
          <Nav />
          <LangSwitcher />
          {user ? <a className="btn acct" href="/account">{user.name}</a> : <a className="btn acct" href="/signin">{t('auth.signin')}</a>}
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
