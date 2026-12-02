'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from './I18nProvider';
import { IconCoins, IconMic, IconStar, IconUpload, IconUser } from './Icons';

const LINKS = [
  ['/', 'nav.sing', IconMic],
  ['/studio', 'nav.studio', IconUpload],
  ['/creators', 'nav.creators', IconCoins],
  ['/pricing', 'nav.pricing', IconStar],
] as const;
const isOn = (href: string, path: string) => (href === '/' ? path === '/' || path.startsWith('/sing') || path.startsWith('/watch') || path.startsWith('/c/') : path.startsWith(href));

export default function Nav() {
  const path = usePathname();
  const { t } = useI18n();
  return (
    <nav className="main" aria-label={t('nav.menu')}>
      {LINKS.map(([href, key]) => {
        const on = isOn(href, path);
        return <Link key={href} href={href} aria-current={on ? 'page' : undefined}>{t(key)}</Link>;
      })}
    </nav>
  );
}

/** Phone navigation: a thumb-reachable tab bar instead of a wrapped header. */
export function TabBar({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const { t } = useI18n();
  const acct = signedIn ? '/account' : '/signin';
  return (
    <nav className="tabbar" aria-label={t('nav.menu')}>
      {LINKS.map(([href, key, Icon]) => (
        <Link key={href} href={href} aria-current={isOn(href, path) ? 'page' : undefined}><Icon /><span>{t(`${key}.short`)}</span></Link>
      ))}
      <Link href={acct} aria-current={path.startsWith('/account') || path.startsWith('/signin') ? 'page' : undefined}><IconUser /><span>{t(signedIn ? 'nav.me' : 'auth.signin')}</span></Link>
    </nav>
  );
}
