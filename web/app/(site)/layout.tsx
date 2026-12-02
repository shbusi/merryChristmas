import Nav from '@/components/Nav';
import LangSwitcher from '@/components/LangSwitcher';
import { getI18n } from '@/lib/i18n/server';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getI18n();
  return (
    <>
      <header className="top">
        <div className="wrap bar">
          <a className="brand" href="/">{t('brand')}</a>
          <Nav />
          <LangSwitcher />
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
