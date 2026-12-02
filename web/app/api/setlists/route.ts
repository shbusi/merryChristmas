// Worship orders (콘티) for a church: any member can use them; making them is a Church-plan tool.
import { hasChurchTools, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { cleanItems } from '@/lib/practice';
import { createSetlist, getSong, listSetlists, newId } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const u = userFromRequest(req);
  if (!u) return fail('unauthorized', 401);
  return json(u.churchId ? listSetlists(u.churchId) : []);
}

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return fail(t('err.auth.required'), 401);
  if (!u.churchId) return fail(t('err.church.needed'), 409);
  if (!hasChurchTools(u)) return fail(t('err.auth.churchPlan'), 402);
  const b = await body<{ title: string; date: string; items: unknown }>(req);
  const title = String(b.title ?? '').trim().slice(0, 80);
  if (!title) return fail(t('err.set.title'));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date ?? '')) ? String(b.date) : undefined;
  const now = new Date().toISOString();
  const s = await createSetlist({ id: newId('sl'), churchId: u.churchId, ownerId: u.id, title, date, items: cleanItems(b.items, getSong), createdAt: now, updatedAt: now });
  return json(s, 201);
}
