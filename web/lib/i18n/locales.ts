// Supported UI locales + Accept-Language negotiation. Self-contained (tests import it directly).

export const LOCALES = ['ko', 'en', 'ja', 'es', 'zh-Hant', 'zh-Hans', 'pt-BR', 'fil', 'vi', 'id'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ko';
export const LOCALE_COOKIE = 'lang';

/** Each language named in itself, so people can find their own. */
export const LOCALE_NAMES: Record<Locale, string> = {
  ko: '한국어', en: 'English', ja: '日本語', es: 'Español', 'zh-Hant': '繁體中文', 'zh-Hans': '简体中文',
  'pt-BR': 'Português (Brasil)', fil: 'Filipino', vi: 'Tiếng Việt', id: 'Bahasa Indonesia',
};

/** Lyric languages may be any of the UI locales; same codes. */
export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

/** Map any BCP 47 tag to one of our locales (or null). */
export function matchLocale(tag: string): Locale | null {
  const t = tag.trim().toLowerCase();
  if (!t) return null;
  if (t.startsWith('zh')) {
    if (/hant|-tw|-hk|-mo/.test(t)) return 'zh-Hant';
    return 'zh-Hans';
  }
  if (t.startsWith('pt')) return 'pt-BR';
  if (t === 'tl' || t.startsWith('tl-') || t.startsWith('fil')) return 'fil';
  if (t === 'in' || t.startsWith('in-')) return 'id'; // legacy Indonesian code
  const base = t.split('-')[0];
  return (LOCALES as readonly string[]).find(l => l.toLowerCase() === base) as Locale | undefined ?? null;
}

/** Pick the best locale from a cookie value and an Accept-Language header. */
export function negotiate(cookie: string | undefined | null, acceptLanguage: string | undefined | null): Locale {
  if (isLocale(cookie)) return cookie;
  const prefs = (acceptLanguage ?? '')
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
      return { tag, q: q ? Number(q.slice(2)) || 0 : 1, i };
    })
    .filter(p => p.tag && p.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const p of prefs) {
    const m = matchLocale(p.tag);
    if (m) return m;
  }
  return DEFAULT_LOCALE;
}
