'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  ['/', '찬양하기'],
  ['/studio', '크리에이터 스튜디오'],
  ['/creators', '정산'],
  ['/pricing', '구독'],
] as const;

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="main" aria-label="메뉴">
      {LINKS.map(([href, label]) => {
        const on = href === '/' ? path === '/' || path.startsWith('/sing') : path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? 'page' : undefined}>{label}</Link>;
      })}
    </nav>
  );
}
