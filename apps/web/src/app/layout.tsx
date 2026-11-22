import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTimeZone } from 'next-intl/server';
import type { ReactNode } from 'react';
import { fontVariables } from './fonts';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'House X',
  description: 'Katuse mõõtmine 3D-s, metall- ja päikesekatuse tooted ning hinnapakkumine aadressi järgi',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [messages, timeZone, locale] = await Promise.all([getMessages(), getTimeZone(), getLocale()]);
  return (
    <html lang={locale} className={fontVariables}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
