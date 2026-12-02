import { createSession } from '@/lib/live/hub';
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { fail, json } from '@/lib/http';

// Signed-in users open sessions; only the holder of controlToken can drive one.
export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  if (!userFromRequest(req)) return fail(t('err.auth.required'), 401);
  return json(createSession(), 201);
}
