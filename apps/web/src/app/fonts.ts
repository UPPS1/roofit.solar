import { IBM_Plex_Mono, Instrument_Serif, Inter_Tight } from 'next/font/google';

// latin-ext for Estonian (š, ž) next to õ, ä, ö, ü.
export const fontSans = Inter_Tight({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-sans',
  display: 'swap',
});

/** Large italic headings (page titles, hero), in the spirit of the Talsinki reference. */
export const fontDisplay = Instrument_Serif({
  subsets: ['latin', 'latin-ext'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
});

/** Labels, filters, small caps-like UI text and numbers in panels. */
export const fontMono = IBM_Plex_Mono({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const fontVariables = `${fontSans.variable} ${fontDisplay.variable} ${fontMono.variable}`;
