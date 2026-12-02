import type { Metadata, Viewport } from 'next';
import { I18nProvider } from '@/components/I18nProvider';
import { getI18n } from '@/lib/i18n/server';
import { MESSAGES } from '@/lib/i18n/messages';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t('meta.title'), description: t('meta.description') };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale } = await getI18n();
  // Korean is the source catalog: missing keys in other locales fall back to it.
  const messages = locale === 'ko' ? MESSAGES.ko : { ...MESSAGES.ko, ...MESSAGES[locale] };
  return (
    <html lang={locale}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Noto+Sans+KR:wght@400;500;700&display=swap" />
      </head>
      <body>
        <I18nProvider locale={locale} messages={messages}>{children}</I18nProvider>
      </body>
    </html>
  );
}
