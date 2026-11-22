import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { LOCALE_COOKIE, messagesByLocale, resolveLocale, timeZone } from './messages';

// next-intl without locale routing: the language comes from a cookie (Estonian by default).
export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = resolveLocale(store.get(LOCALE_COOKIE)?.value);
  return { locale, messages: messagesByLocale[locale], timeZone };
});
