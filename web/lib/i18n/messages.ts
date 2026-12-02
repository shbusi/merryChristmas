// All UI catalogs (server only; the root layout hands the active one to the client).
import type { Messages } from './core';
import type { Locale } from './locales';
import ko from '@/messages/ko.json';
import en from '@/messages/en.json';
import ja from '@/messages/ja.json';
import es from '@/messages/es.json';
import zhHant from '@/messages/zh-Hant.json';
import zhHans from '@/messages/zh-Hans.json';
import ptBR from '@/messages/pt-BR.json';
import fil from '@/messages/fil.json';
import vi from '@/messages/vi.json';
import id from '@/messages/id.json';

export const MESSAGES: Record<Locale, Messages> = {
  ko, en, ja, es, 'zh-Hant': zhHant, 'zh-Hans': zhHans, 'pt-BR': ptBR, fil, vi, id,
};
