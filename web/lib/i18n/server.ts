// Server-side locale resolution for pages (next/headers) and route handlers (Request).
import { cookies, headers } from 'next/headers';
import { makeT, money, moneyExact, num } from './core';
import { LOCALE_COOKIE, negotiate, type Locale } from './locales';
import { MESSAGES } from './messages';

export async function getLocale(): Promise<Locale> {
  const [c, h] = await Promise.all([cookies(), headers()]);
  return negotiate(c.get(LOCALE_COOKIE)?.value, h.get('accept-language'));
}

export function i18nFor(locale: Locale) {
  return {
    locale,
    t: makeT(MESSAGES[locale], MESSAGES.ko),
    money: (c: number) => money(c, locale),
    moneyExact: (c: number) => moneyExact(c, locale),
    num: (n: number) => num(n, locale),
  };
}

export async function getI18n() {
  return i18nFor(await getLocale());
}

/** For route handlers: errors come back in the caller's language. */
export function i18nForRequest(req: Request) {
  const cookie = /(?:^|;\s*)lang=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  return i18nFor(negotiate(cookie ? decodeURIComponent(cookie) : null, req.headers.get('accept-language')));
}
