import Nav from '@/components/Nav';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="wrap bar">
          <a className="brand" href="/">찬양방</a>
          <Nav />
        </div>
      </header>
      <main className="wrap">{children}</main>
    </>
  );
}
