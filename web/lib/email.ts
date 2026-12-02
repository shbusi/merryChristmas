// Transactional email. Uses Resend when RESEND_API_KEY is set; otherwise (development / demo)
// the caller shows the sign-in link on screen instead of sending it.
import { i18nFor } from './i18n/server';
import type { Locale } from './i18n/locales';

export const emailEnabled = () => !!process.env.RESEND_API_KEY?.trim();

export async function sendSignInEmail(to: string, url: string, locale: Locale): Promise<void> {
  const { t } = i18nFor(locale);
  const from = process.env.EMAIL_FROM || 'Chanyang Room <no-reply@chanyang.room>';
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to,
      subject: t('auth.email.subject'),
      text: `${t('auth.email.body')}\n\n${url}\n\n${t('auth.email.ignore')}`,
    }),
  });
  if (!r.ok) throw new Error(`email failed (${r.status})`);
}
