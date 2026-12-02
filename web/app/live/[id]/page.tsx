import LiveView from '@/components/LiveView';

export const metadata = { title: 'Chanyang Room · Live' };

export default async function LivePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; audio?: string; offset?: string }>;
}) {
  const { id } = await params;
  const q = await searchParams;
  return (
    <LiveView
      sessionId={id}
      view={q.view === 'screen' ? 'screen' : 'overlay'}
      audio={q.audio === '1'}
      offsetMs={Math.max(-1000, Math.min(1000, Number(q.offset) || 0))}
    />
  );
}
