import { NextResponse } from 'next/server';
import { SESSION_COOKIE, signOut } from '@/lib/auth';

export async function POST(req: Request) {
  const raw = /(?:^|;\s*)cy_session=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  await signOut(raw ? decodeURIComponent(raw) : undefined);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
