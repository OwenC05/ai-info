'use client';

import {
  memo,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';
import { prepareSearch, searchGlossary, type SearchEntry } from '@/lib/glossary-search';

export interface GlossaryItem {
  /** The entry's id on the page: `termId(term)`. */
  id: string;
  term: string;
  /** The explanation and where it was first explained, already rendered on the server. */
  body: ReactNode;
}

export interface GlossaryLetter {
  letter: string;
  /** The id of the letter's heading. */
  id: string;
  items: GlossaryItem[];
}

/** The id the address points at ("term-kv-cache" in /glossary#term-kv-cache), kept up to date as the reader moves about the page. */
function subscribeToAddress(changed: () => void): () => void {
  window.addEventListener('hashchange', changed);
  window.addEventListener('popstate', changed);
  return () => {
    window.removeEventListener('hashchange', changed);
    window.removeEventListener('popstate', changed);
  };
}
const addressedId = (): string => window.location.hash.slice(1);
const noAddress = (): string => '';

const Entry = memo(function Entry({ item, open, addressed }: { item: GlossaryItem; open: boolean; addressed: boolean }) {
  return (
    <li className={addressed ? 'glossary__entry glossary__entry--addressed' : 'glossary__entry'} id={item.id}>
      {/* The reader opens and closes an entry themselves; `open` only changes when a search or the address opens it for them. */}
      <details className="glossary__details" open={open}>
        <summary className="glossary__summary">
          {/* The span is the row's box, so that the highlighter stays a stroke along each line of a long term. */}
          <span className="glossary__name">
            <mark className="glossary__term">{item.term}</mark>
          </span>
        </summary>
        {item.body}
      </details>
    </li>
  );
});

/**
 * The glossary as the reader uses it: a search box, the letters to jump to, and the entries.
 * Every entry arrives rendered from the server and is in the page from the start. This component only decides
 * which of them to show and in what order, so the search works on what is already there.
 */
export function GlossaryBrowser({ letters }: { letters: GlossaryLetter[] }) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const index = useRef<HTMLElement>(null);
  /** Where to put the keyboard's focus, or which entry to bring into view, once the whole list is back. */
  const afterClearing = useRef<{ focusIndex?: boolean; show?: string }>({});

  const [typed, setTyped] = useState('');
  const [searchable, setSearchable] = useState<SearchEntry[] | null>(null);
  // The box shows each letter at once; the list follows as soon as it can, so typing never waits for a long list.
  const query = useDeferredValue(typed);
  const addressed = useSyncExternalStore(subscribeToAddress, addressedId, noAddress);

  const items = useMemo(() => new Map(letters.flatMap((group) => group.items).map((item) => [item.id, item])), [letters]);
  const found = useMemo(() => (searchable ? searchGlossary(searchable, query) : null), [searchable, query]);
  const count = found ? found.inTerm.length + found.inText.length : 0;
  const searching = found !== null;

  function search(value: string) {
    // The explanations are read from the page, the first time something is typed and while every entry is still
    // on it, rather than being sent a second time as data: on a glossary of hundreds that would double the page.
    if (value !== '' && searchable === null) {
      setSearchable(
        prepareSearch(
          [...items.values()].map(({ id, term }) => ({
            id,
            term,
            text: document.getElementById(id)?.querySelector('.glossary__text')?.textContent ?? '',
          })),
        ),
      );
    }
    setTyped(value);
  }

  function clear(after: { focusIndex?: boolean; show?: string } = {}) {
    if (input.current) input.current.value = '';
    afterClearing.current = after;
    search('');
  }

  // The box is the browser's own until the scripts load, so the reader may have typed in it already. Once, when
  // the page starts, what they typed becomes the search. An address that points at an entry wins over it: the
  // page was opened to show that entry, so it does not start with a search that might hide it.
  useEffect(() => {
    const before = input.current?.value ?? '';
    if (before === '') return;
    if (items.has(addressedId())) input.current!.value = '';
    else search(before);
  }, []);

  // The reader went back to an address that points at an entry the search has hidden: show the entry, not the
  // search. Only when the address changes, because a search typed afterwards may hide the entry: the reader asked.
  useEffect(() => {
    if (found === null || !items.has(addressed)) return;
    if (!found.inTerm.includes(addressed) && !found.inText.includes(addressed)) clear({ show: addressed });
  }, [addressed]);

  // A new search starts from its first result, even when the reader typed it from far down the list.
  const shown = useRef(query);
  useLayoutEffect(() => {
    if (shown.current === query) return;
    shown.current = query;
    const { focusIndex, show } = afterClearing.current;
    if (query === '') afterClearing.current = {};

    const wanted = query === '' && show ? document.getElementById(show) : null;
    if (wanted) {
      wanted.scrollIntoView({ behavior: 'instant' });
      return;
    }
    const above = root.current?.getBoundingClientRect().top ?? 0;
    if (above < 0) window.scrollBy({ top: above, behavior: 'instant' });
    // The button that brought the list back has gone, so the focus moves to the letters: next to them, not lost.
    if (query === '' && focusIndex) index.current?.focus({ preventScroll: true });
  }, [query]);

  function dismissKeyboard(event: FormEvent) {
    event.preventDefault();
    // The results are already on the page. The search key on a phone's keyboard puts the keyboard away to show them.
    input.current?.blur();
  }

  const entry = (id: string, open: boolean) => {
    const item = items.get(id);
    return item ? <Entry key={id} item={item} open={open || id === addressed} addressed={id === addressed} /> : null;
  };

  return (
    <div className="glossary" ref={root}>
      <form className="glossary__bar" role="search" onSubmit={dismissKeyboard}>
        <label className="glossary__label" htmlFor="glossary-search">
          Search
        </label>
        <div className="glossary__field">
          <input
            ref={input}
            className="glossary__input"
            id="glossary-search"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => search(event.currentTarget.value)}
          />
          {typed !== '' && (
            <button
              className="glossary__clear"
              type="button"
              aria-label="Clear the search"
              onClick={() => {
                clear();
                input.current?.focus();
              }}
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {/* While a search is on, the results are in order of how well they match, not A to Z, so there are no letters to jump to. */}
      {!searching && (
        <nav className="glossary__index" aria-label="Jump to a letter" ref={index} tabIndex={-1}>
          <ul className="glossary__letters" role="list">
            {letters.map(({ letter, id }) => (
              <li key={id}>
                <a className="glossary__jump" href={`#${id}`}>
                  {letter}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="glossary__status" role="status">
        {searching &&
          (count > 0 ? (
            <p className="glossary__count">
              {count} of {items.size} {count === 1 ? 'matches' : 'match'}
            </p>
          ) : (
            <p className="glossary__none">Nothing matches “{query.trim()}”.</p>
          ))}
      </div>

      {!searching &&
        letters.map((group) => (
          <div className="glossary__group" key={group.id}>
            <h2 className="glossary__letter" id={group.id}>
              {group.letter}
            </h2>
            <ul className="glossary__entries" role="list">
              {group.items.map((item) => entry(item.id, false))}
            </ul>
          </div>
        ))}

      {searching && count === 0 && (
        <div className="glossary__empty">
          <p className="glossary__hint">Try the first few letters of the term, or a word from its explanation.</p>
          <button className="glossary__all" type="button" onClick={() => clear({ focusIndex: true })}>
            Show the whole glossary
          </button>
        </div>
      )}

      {searching && found.inTerm.length > 0 && (
        <ul className="glossary__entries glossary__entries--found" role="list">
          {/* A search that names a term, or has come down to one, has its answer: that entry opens. The rest stay a list to pick from. */}
          {found.inTerm.map((id) => entry(id, found.inTerm.length === 1 || found.exact.includes(id)))}
        </ul>
      )}

      {searching && found.inText.length > 0 && (
        <div className="glossary__group">
          <h2 className="glossary__letter">Mentioned in the explanation of</h2>
          <ul className="glossary__entries" role="list">
            {found.inText.map((id) => entry(id, false))}
          </ul>
        </div>
      )}
    </div>
  );
}
