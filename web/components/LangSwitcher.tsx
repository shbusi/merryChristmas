'use client';
import { useRouter } from 'next/navigation';
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES, type Locale } from '@/lib/i18n/locales';
import { useI18n } from './I18nProvider';
import { IconGlobe } from './Icons';

export default function LangSwitcher() {
  const { locale, t } = useI18n();
  const router = useRouter();
  function change(l: Locale) {
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(l)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <label className="lang">
      <span className="sr-only">{t('nav.language')}</span>
      <IconGlobe />
      <select value={locale} onChange={e => change(e.target.value as Locale)} aria-label={t('nav.language')}>
        {LOCALES.map(l => <option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
