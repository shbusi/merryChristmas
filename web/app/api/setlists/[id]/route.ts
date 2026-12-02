import { hasChurchTools, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { cleanItems } from '@/lib/practice';
import { deleteSetlist, getSetlist, getSong, patchSetlist } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

function guard(req: Request, id: string, write: boolean) {
  const { t } = i18nForRequest(req);
  const u = userFromRequest(req);
  if (!u) return { err: fail(t('err.auth.required'), 401) };
  const s = getSetlist(id);
  if (!s || s.churchId !== u.churchId) return { err: fail(t('err.set.notFound'), 404) }; // other churches' orders don't exist for you
  if (write && !hasChurchTools(u)) return { err: fail(t('err.auth.churchPlan'), 402) };
  return { s, t };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = guard(req, (await params).id, false);
  return g.err ?? json(g.s);
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = guard(req, (await params).id, true);
  if (g.err) return g.err;
  const b = await body<{ title?: string; date?: string; items?: unknown }>(req);
  const patch: Parameters<typeof patchSetlist>[1] = {};
  if (b.title !== undefined) { const title = String(b.title).trim().slice(0, 80); if (!title) return fail(g.t('err.set.title')); patch.title = title }
  if (b.date !== undefined) patch.date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date) : undefined;
  if (b.items !== undefined) patch.items = cleanItems(b.items, getSong);
  return json(await patchSetlist(g.s.id, patch));
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = guard(req, (await params).id, true);
  if (g.err) return g.err;
  await deleteSetlist(g.s.id);
  return json({ ok: true });
}
