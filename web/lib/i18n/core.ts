// Translation function + locale-aware formatting. Self-contained apart from locales.ts.
import type { Locale } from './locales.ts';

export type Messages = Record<string, string>;
export type Vars = Record<string, string | number>;
export type T = (key: string, vars?: Vars) => string;

/** Lookup in the locale, then the fallback (Korean source), then show the key so gaps are visible. */
export function makeT(messages: Messages, fallback: Messages = {}): T {
  return (key, vars) => {
    const raw = messages[key] ?? fallback[key] ?? key;
    return vars ? raw.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : raw;
  };
}

/** Prices are charged in USD for now; only the formatting follows the reader's locale. */
export function money(cents: number, locale: Locale): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** Exact amounts for ledgers and tables: always two decimals. */
export function moneyExact(cents: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2 }).format(cents / 100);
}

export const num = (n: number, locale: Locale) => new Intl.NumberFormat(locale).format(n);
