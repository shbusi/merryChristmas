'use client';
import { useI18n } from './I18nProvider';

export default function RightsPill({ rights }: { rights: string }) {
  const { t } = useI18n();
  if (rights === 'pd') return <span className="pill">{t('rights.pd')}</span>;
  if (rights === 'original') return <span className="pill orig">{t('rights.original')}</span>;
  return <span className="pill muted">{t('rights.unknown')}</span>;
}
