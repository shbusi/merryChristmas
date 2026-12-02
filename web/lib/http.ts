import { NextResponse } from 'next/server';
import { config } from './config';
import { isAdminUser, userFromRequest } from './auth';

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function body<T>(req: Request): Promise<Partial<T>> {
  try { return (await req.json()) as Partial<T> } catch { return {} }
}

/** Admin routes: Bearer ADMIN_TOKEN. Without a token configured, allowed only outside production. */
export function isAdmin(req: Request): boolean {
  if (isAdminUser(userFromRequest(req))) return true;
  if (!config.adminToken) return process.env.NODE_ENV !== 'production';
  return req.headers.get('authorization') === `Bearer ${config.adminToken}`;
}

export function cents(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isInteger(n) ? n : null;
}
