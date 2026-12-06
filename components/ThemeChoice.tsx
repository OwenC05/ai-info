'use client';

import { useId, useLayoutEffect, useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY, applyTheme, parseThemeChoice, type ThemeChoice as Choice } from '@/lib/theme';

const OPTIONS: ReadonlyArray<{ value: Choice; label: string }> = [
  { value: 'auto', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const listeners = new Set<() => void>();
/** The choice in use on this page. Kept here as well as in storage so that it still works when storage is blocked. */
let current: Choice | undefined;

function storedChoice(): Choice {
  try {
    return parseThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    // Storage is blocked (private browsing): the app follows the device, and a choice lasts until the page is closed.
    return 'auto';
  }
}

function themeChoice(): Choice {
  current ??= storedChoice();
  return current;
}

/** Changes the theme now, remembers it on this device, and tells the setting to show it. */
function chooseTheme(choice: Choice): void {
  current = choice;
  try {
    if (choice === 'auto') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Not remembered, but still applied below.
  }
  applyTheme(choice, document);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab or window of the app changed it: follow, so that two open pages never disagree.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    current = storedChoice();
    applyTheme(current, document);
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

const followDevice = (): Choice => 'auto';

/** The Appearance setting: follow the device, or always light, or always dark. Remembered on this device. */
export function ThemeChoice() {
  // 'auto' while the page is rendered on the server and on the first render in the browser, then the reader's choice.
  // The page itself does not wait for this: the script in the page's head has already applied the choice by then.
  const choice = useSyncExternalStore(subscribe, themeChoice, followDevice);
  const hint = useId();

  // Puts the choice back when something takes it away after that script has run: React resets the attributes of
  // `<html>` when it remounts the page in development, and moving between pages can bring a fresh pair of toolbar
  // colours into the head.
  useLayoutEffect(() => {
    const apply = () => applyTheme(themeChoice(), document);
    apply();
    const head = new MutationObserver(apply);
    head.observe(document.head, { childList: true });
    return () => head.disconnect();
  }, []);

  return (
    <fieldset className="appearance">
      <legend className="appearance__legend">Appearance</legend>
      <div className="appearance__options">
        {OPTIONS.map(({ value, label }) => (
          <label key={value} className="appearance__option">
            <input
              className="appearance__input"
              type="radio"
              name="appearance"
              value={value}
              checked={choice === value}
              onChange={() => chooseTheme(value)}
              aria-describedby={value === 'auto' ? hint : undefined}
            />
            {label}
          </label>
        ))}
      </div>
      <p className="appearance__hint" id={hint}>
        Automatic follows the light or dark setting of your device.
      </p>
    </fieldset>
  );
}
