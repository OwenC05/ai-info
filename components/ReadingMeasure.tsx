'use client';

import { useEffect, useRef } from 'react';

/**
 * Publishes an element's height as a custom property on the page, for the stylesheet to place other things by.
 *
 * The reading bar and the pinned "new edition" line grow to more rows when the reader's text size is large,
 * so what they cover at the top of the screen is measured and not assumed. Until the element has been
 * measured, and without scripts, the stylesheet's own value for the property stands.
 *
 * Give the returned ref to the element. Nothing is measured while `active` is false.
 */
export function usePublishedHeight<T extends HTMLElement>(property: `--${string}`, active: boolean) {
  const element = useRef<T>(null);

  useEffect(() => {
    const measured = element.current;
    if (!active || !measured) return;
    const root = document.documentElement;
    // Runs when the element changes size (first of all when it appears), never while scrolling.
    const observer = new ResizeObserver(() => root.style.setProperty(property, `${measured.offsetHeight}px`));
    observer.observe(measured);
    return () => {
      observer.disconnect();
      root.style.removeProperty(property);
    };
  }, [property, active]);

  return element;
}
