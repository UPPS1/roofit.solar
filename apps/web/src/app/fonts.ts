import { Figtree, Outfit } from 'next/font/google';

// House X design: Outfit for headings, Figtree for text and labels. latin-ext for Estonian (š, ž)
// next to õ, ä, ö, ü.
export const fontSans = Figtree({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

/** Bold, tightly set headings (page titles, hero). */
export const fontDisplay = Outfit({
  subsets: ['latin', 'latin-ext'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

export const fontVariables = `${fontSans.variable} ${fontDisplay.variable}`;
