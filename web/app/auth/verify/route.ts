import { NextResponse } from 'next/server';
import { SESSION_COOKIE, redeemLoginLink, sessionCookieOptions } from '@/lib/auth';
import { config } from '@/lib/config';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') ?? '';
  const r = await redeemLoginLink(token);
  if (!r) return NextResponse.redirect(`${config.appUrl}/signin?expired=1`, 303);
  const res = NextResponse.redirect(`${config.appUrl}${r.next}`, 303);
  res.cookies.set(SESSION_COOKIE, r.sessionId, sessionCookieOptions);
  return res;
}
