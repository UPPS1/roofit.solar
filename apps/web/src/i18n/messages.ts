import adminEn from '../../messages/en/admin.json';
import builderEn from '../../messages/en/builder.json';
import commonEn from '../../messages/en/common.json';
import customerEn from '../../messages/en/customer.json';
import admin from '../../messages/et/admin.json';
import builder from '../../messages/et/builder.json';
import common from '../../messages/et/common.json';
import customer from '../../messages/et/customer.json';

/**
 * Estonian is the main language, English the second one. Texts live in messages/{locale}/*.json
 * (one namespace per file); every English file has exactly the keys of its Estonian file (checked
 * by messages.test.ts). The choice is kept in a cookie, there is no locale in the URL.
 */
export const LOCALES = ['et', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'et';
export const LOCALE_COOKIE = 'NEXT_LOCALE';
export const timeZone = 'Europe/Tallinn';

export const messages = { common, customer, admin, builder };
export type Messages = typeof messages;
export const messagesByLocale: Record<Locale, Messages> = {
  et: messages,
  en: { common: commonEn, customer: customerEn, admin: adminEn, builder: builderEn },
};

/** Default locale for tests and anything outside a request. */
export const locale: Locale = DEFAULT_LOCALE;

export function resolveLocale(value: string | null | undefined): Locale {
  return (LOCALES as readonly string[]).includes(value ?? '') ? (value as Locale) : DEFAULT_LOCALE;
}

/** Intl locale for numbers: Estonian uses a decimal comma, English a decimal point. */
export const numberLocale = (l: Locale) => (l === 'en' ? 'en-GB' : 'et-EE');
