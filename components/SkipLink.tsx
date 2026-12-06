'use client';

import type { MouseEvent } from 'react';

/**
 * The first thing a keyboard reaches on every page: a way past the header, straight to the reading.
 * It stays out of sight until it has focus. Every page's `<main>` has `id="content"`.
 */
export function SkipLink() {
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    const content = document.getElementById('content');
    // No such element: let the link go to its address as an ordinary link would.
    if (!content) return;
    event.preventDefault();
    // A `<main>` cannot take focus until it is told it may; -1 keeps it out of the Tab order.
    if (!content.hasAttribute('tabindex')) content.setAttribute('tabindex', '-1');
    // Focus is moved, not only the scroll position, so that the next Tab and a screen reader both start in the content.
    content.focus({ preventScroll: true });
    content.scrollIntoView();
  };

  return (
    <a className="skip-link" href="#content" onClick={skip}>
      Skip to content
    </a>
  );
}
