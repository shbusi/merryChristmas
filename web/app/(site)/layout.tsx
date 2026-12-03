import Link from 'next/link';
import Nav, { TabBar } from '@/components/Nav';
import { Mark } from '@/components/Icons';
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
          <Link className="brand" href="/"><Mark />{t('brand')}</Link>
          <Nav />
          <LangSwitcher />
          {user ? <a className="btn acct" href="/account">{user.name}</a> : <a className="btn acct" href="/signin">{t('auth.signin')}</a>}
        </div>
      </header>
      <main className="wrap">{children}</main>
      <footer className="foot">
        <div className="wrap foot-in">
          <span className="brand"><Mark />{t('brand')}</span>
          <span className="note">{t('meta.description')}</span>
          <span className="foot-links"><Link href="/support">{t('nav.pricing')}</Link><Link href="/studio">{t('nav.studio')}</Link><Link href="/creators">{t('nav.creators')}</Link></span>
        </div>
      </footer>
      <TabBar signedIn={!!user} />
    </>
  );
}
