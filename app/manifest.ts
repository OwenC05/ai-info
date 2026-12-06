import type { MetadataRoute } from 'next';
import { PAGE_COLOUR } from '@/lib/theme';

/**
 * The colour of the splash screen Android shows while the installed app starts, and of the status bar above it.
 *
 * A manifest can hold only one of each. Neither MDN's manifest reference nor its browser compatibility data lists
 * a member that varies with the device's light or dark setting, and web.dev's manifest guide says to use the
 * page's `<meta name="theme-color" media="...">` for that, which only takes effect once a page has loaded
 * (checked December 2026). So one colour has to serve both kinds of reader, and it is the board green:
 * - The app is opened first thing in the morning. A reader on a dark phone, often in a dim room, would get a
 *   full-screen flash of bright paper before the dark page. A reader on a light phone gets a moment of dark green
 *   before the paper page, which is the gentler of the two mistakes.
 * - It is the colour of the app icon's tile, so the icon sits on the splash without an edge, as one drawing.
 * Once a page is showing, its own theme-color tags take over and the status bar follows the theme (app/layout.tsx).
 */
const SPLASH = PAGE_COLOUR.dark;

/** What Android needs to install the site as an app: a name, a start page and icons. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AI Briefing',
    short_name: 'Briefing',
    description: 'A daily briefing on AI research and news, with one deep dive.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: SPLASH,
    theme_color: SPLASH,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
