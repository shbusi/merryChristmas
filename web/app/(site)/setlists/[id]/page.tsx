import { notFound, redirect } from 'next/navigation';
import SetlistEditor from '@/components/SetlistEditor';
import { currentUser, hasChurchTools } from '@/lib/auth';
import { getI18n } from '@/lib/i18n/server';
import { getSetlist, listSongs } from '@/lib/store';
import { titleIn } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

export default async function SetlistPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/signin?next=/setlists/${id}`);
  const s = getSetlist(id);
  if (!s || s.churchId !== user.churchId) notFound();
  const { locale } = await getI18n();
  const catalog = listSongs().filter(x => x.status === 'ready').map(x => ({ id: x.id, title: titleIn(x, locale), keys: x.keys, durationSec: x.durationSec }));
  return <SetlistEditor id={s.id} initial={{ title: s.title, date: s.date, items: s.items }} catalog={catalog} canEdit={hasChurchTools(user)} />;
}
