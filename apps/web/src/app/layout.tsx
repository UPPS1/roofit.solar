import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTimeZone } from 'next-intl/server';
import type { ReactNode } from 'react';
import { fontVariables } from './fonts';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'roofit.solar',
  description: 'Katuse mõõtmine ja päikesepaneelide paigutus aadressi järgi',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [messages, timeZone] = await Promise.all([getMessages(), getTimeZone()]);
  return (
    <html lang="et" className={fontVariables}>
      <body>
        <NextIntlClientProvider messages={messages} timeZone={timeZone}>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
