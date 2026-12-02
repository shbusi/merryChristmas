'use client';
import { createContext, useContext, useMemo } from 'react';
import { makeT, money, moneyExact, num, type Messages } from '@/lib/i18n/core';
import type { Locale } from '@/lib/i18n/locales';

type Ctx = { locale: Locale; messages: Messages };
const I18nCtx = createContext<Ctx>({ locale: 'ko', messages: {} });

export function I18nProvider({ locale, messages, children }: Ctx & { children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useI18n() {
  const { locale, messages } = useContext(I18nCtx);
  return useMemo(() => ({
    locale,
    t: makeT(messages),
    money: (c: number) => money(c, locale),
    moneyExact: (c: number) => moneyExact(c, locale),
    num: (n: number) => num(n, locale),
  }), [locale, messages]);
}
