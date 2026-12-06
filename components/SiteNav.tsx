'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** The same drawing as the app icon, simplified for this size: a paragraph with one line highlighted. */
function Mark() {
  return (
    <svg className="site-header__mark" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <rect className="site-header__mark-tile" width="20" height="20" rx="4.4" />
      <rect className="site-header__mark-line" x="5.25" y="4.9" width="9.5" height="1.7" rx="0.85" />
      <rect className="site-header__mark-highlight" x="4.25" y="8.1" width="11.5" height="3.8" rx="0.9" />
      <rect className="site-header__mark-line" x="5.25" y="13.4" width="6" height="1.7" rx="0.85" />
    </svg>
  );
}

const SECTIONS = [
  { href: '/archive', name: 'Archive' },
  { href: '/glossary', name: 'Glossary' },
];

/**
 * The header's links. The one that leads to the page being shown says so with `aria-current`, which the
 * stylesheet turns into an underline. A briefing that is not at `/` has no link of its own here, so nothing is marked.
 * This is a client component only because the address of the current page is not known to the shared layout.
 */
export function SiteNav() {
  const pathname = usePathname();
  const current = (href: string) => (pathname === href ? 'page' : undefined);

  return (
    <>
      <Link className="site-header__name" href="/" aria-current={current('/')}>
        <Mark />
        <span className="site-header__name-text">AI Briefing</span>
      </Link>
      <nav className="site-header__nav" aria-label="Sections">
        {SECTIONS.map(({ href, name }) => (
          <Link key={href} className="site-header__link" href={href} aria-current={current(href)}>
            {name}
          </Link>
        ))}
      </nav>
    </>
  );
}
