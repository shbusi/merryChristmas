'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from './I18nProvider';

const LINKS = [
  ['/', 'nav.sing'],
  ['/studio', 'nav.studio'],
  ['/creators', 'nav.creators'],
  ['/pricing', 'nav.pricing'],
] as const;

export default function Nav() {
  const path = usePathname();
  const { t } = useI18n();
  return (
    <nav className="main" aria-label={t('nav.menu')}>
      {LINKS.map(([href, key]) => {
        const on = href === '/' ? path === '/' || path.startsWith('/sing') : path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? 'page' : undefined}>{t(key)}</Link>;
      })}
    </nav>
  );
}
