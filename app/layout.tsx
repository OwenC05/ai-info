import type { Metadata, Viewport } from 'next';
import { Atkinson_Hyperlegible_Next, Literata } from 'next/font/google';
import type { ReactNode } from 'react';
import { EditionNotice } from '@/components/EditionNotice';
import { OfflineReading } from '@/components/OfflineReading';
import { ReadingBar } from '@/components/ReadingBar';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { SkipLink } from '@/components/SkipLink';
import { editionDates } from '@/lib/editions';
import { deepDivePath, editionPath } from '@/lib/format';
import { PAGE_COLOUR, THEME_SCRIPT, toolbarMedia } from '@/lib/theme';
import './globals.css';
import './styles/chrome.css';
import './styles/reading-bar.css';
import './styles/edition.css';
import './styles/story.css';
import './styles/glossary.css';

// Headings, labels and notes: a face drawn so that similar letters are hard to confuse.
const sans = Atkinson_Hyperlegible_Next({ subsets: ['latin'], variable: '--font-sans', display: 'swap', adjustFontFallback: false });
// Long-form reading: a face designed for books on screens. This is the upright, which every page needs straight away.
const serif = Literata({ subsets: ['latin'], style: 'normal', axes: ['opsz'], variable: '--font-serif', display: 'swap' });
// Its italic, which only an emphasised word here and there uses. It is a font of its own so that it can be left out of
// the preloads (`preload` is one setting for every file a call loads): the browser fetches it the first time a page
// has italic text to show, and not before. Both calls write their @font-face rules for the one family "Literata",
// so italic text finds this true italic by itself and nothing has to ask for it by name.
const serifItalic = Literata({ style: 'italic', axes: ['opsz'], variable: '--font-serif-italic', display: 'swap', preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: 'AI Briefing', template: '%s | AI Briefing' },
  description: 'A daily briefing on AI research and news, with one deep dive.',
  // A personal reading app: keep it out of search engines.
  robots: { index: false, follow: false },
};

// One toolbar colour for each theme, picked by the device. When the reader has fixed a theme in the Appearance
// setting, lib/theme.ts changes which of the two applies; the colours themselves stay as they are here.
export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: toolbarMedia('auto', 'light'), color: PAGE_COLOUR.light },
    { media: toolbarMedia('auto', 'dark'), color: PAGE_COLOUR.dark },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [latest] = await editionDates();
  const keepForLater = ['/', '/archive', '/glossary', ...(latest ? [editionPath(latest), deepDivePath(latest)] : [])];

  return (
    // The script below may add data-theme to this element before React starts, which React must then leave alone.
    <html lang="en-GB" className={`${sans.variable} ${serif.variable} ${serifItalic.variable}`} suppressHydrationWarning>
      <head>
        {/* Applies a theme the reader has fixed before anything is painted, so the other one never flashes first. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SkipLink />
        <ReadingBar />
        <SiteHeader />
        <EditionNotice latest={latest ?? null} />
        {children}
        <SiteFooter />
        <OfflineReading pages={keepForLater} />
      </body>
    </html>
  );
}
