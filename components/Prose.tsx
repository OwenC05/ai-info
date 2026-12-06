import type { ReactElement, ReactNode } from 'react';
import Markdown, { type Components, type ExtraProps, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { webLink } from '@/lib/format';
import { sectionIds, sectionLabel } from '@/lib/sections';
import { placeMarks, type Markable, type TextRun } from '@/lib/terms';
import { smartQuotes } from '@/lib/typography';

/*
  Edition text is Markdown written by a model. It is turned into a tree of HTML elements, and before that tree is
  drawn three things are done to it here: the first use of each concept is marked, with its explanation placed
  next to the paragraph that uses it; straight quotes become curly; and the sections of an article are numbered.
*/

/** The HTML tree react-markdown builds. Its types are not installed on their own, so they are read off its props. */
type HastElement = NonNullable<ExtraProps['node']>;
type HastNode = HastElement['children'][number];
type HastText = Extract<HastNode, { type: 'text' }>;
interface HastParent {
  children: HastNode[];
}

/**
 * `prose` is paragraphs of briefing text, `inline` is one run of text inside a paragraph the caller provides,
 * and `article` is a full article with headings, lists and tables.
 */
type Mode = 'prose' | 'inline' | 'article';

/** What the renderer needs from whoever wants terms marked. `TermMarking` is the one that provides it. */
export interface TermMarker {
  /** Every concept that may be marked, each at most once. */
  readonly terms: readonly Markable[];
  /** Whether the concept at this place in `terms` already has its mark, here or in text rendered earlier. */
  isMarked(index: number): boolean;
  setMarked(index: number): void;
  /** The term's words in the text, made into something the reader can tap. */
  renderMark(index: number, words: ReactNode): ReactNode;
  /** The explanation, as it appears next to the paragraph that uses the term. */
  renderNote(index: number, placement: 'inline' | 'margin'): ReactNode;
  /** Whether each note also gets a copy for the margin of a wide screen, placed before its paragraph. */
  readonly margin: boolean;
}

// Stand-ins for a mark and a note while the text is still a tree. Neither is a real HTML element.
const MARK = 'term-mark';
const NOTE = 'term-note';

const INLINE_ELEMENTS = ['strong', 'em', 'code', 'a'];
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
/** A mark here would be a button inside a link, would change code, or would compete with the heading. */
const NEVER_MARKED = new Set(['a', 'code', 'pre', ...HEADINGS]);
/** Code is shown exactly as written. */
const VERBATIM = new Set(['code', 'pre']);
/** Elements that start a new line of thought: no word or sentence runs from one into the next. */
const BLOCKS = new Set(['p', 'li', 'td', 'th', 'blockquote', 'pre', 'ul', 'ol', 'table', 'thead', 'tbody', 'tr', 'hr', ...HEADINGS]);

const text = (value: string): HastText => ({ type: 'text', value });
const element = (tagName: string, properties: HastElement['properties'], children: HastNode[] = []): HastElement => ({
  type: 'element',
  tagName,
  properties,
  children,
});

/** Edition text is written by a model that read pages from the web: links are checked, and raw HTML is never rendered. */
const shared: Components = {
  a({ node: _node, href, children, ...rest }) {
    const url = href ? webLink(href) : null;
    return url ? (
      <a {...rest} href={url}>
        {children}
      </a>
    ) : (
      <>{children}</>
    );
  },
};

const article: Components = {
  ...shared,
  // The page already has its title as the only h1.
  h1: 'h2',
  table({ node: _node, ...rest }) {
    return (
      <div className="table-scroll">
        <table {...rest} />
      </div>
    );
  },
};

function componentsFor(mode: Mode, marker: TermMarker | undefined): Components {
  const base = mode === 'article' ? article : shared;
  if (!marker) return base;
  const which = (node: HastElement | undefined) => Number(node?.properties.term);
  const marks: Record<string, (props: ExtraProps & { children?: ReactNode }) => ReactNode> = {
    [MARK]: ({ node, children }) => marker.renderMark(which(node), children),
    [NOTE]: ({ node }) => marker.renderNote(which(node), node?.properties.placement === 'margin' ? 'margin' : 'inline'),
  };
  return { ...base, ...marks } as Components;
}

/** Where a note goes for a mark found under these ancestors, outermost first. */
type Host = { after: HastElement; within: HastParent } | { inside: HastElement } | null;

function hostOf(trail: HastElement[], root: HastParent): Host {
  for (let depth = trail.length - 1; depth >= 0; depth -= 1) {
    const ancestor = trail[depth]!;
    const within = trail[depth - 1] ?? root;
    if (ancestor.tagName === 'p') return { after: ancestor, within };
    if (ancestor.tagName === 'li') return { inside: ancestor };
    // A note cannot open inside a table without breaking its columns, so it follows the whole table.
    if (ancestor.tagName === 'table') return { after: ancestor, within };
  }
  const outermost = trail[0];
  return outermost ? { after: outermost, within: root } : null;
}

/** Marks the first use of each concept that is still waiting for one, and puts its notes beside that paragraph. */
function markTerms(root: HastParent, mode: Mode, marker: TermMarker): void {
  const runs: TextRun[] = [];
  const places: ({ node: HastText; parent: HastParent; trail: HastElement[] } | null)[] = [];
  const gap = () => {
    runs.push({ text: '\n', markable: false });
    places.push(null);
  };

  const read = (parent: HastParent, trail: HastElement[], markable: boolean) => {
    for (const node of parent.children) {
      if (node.type === 'text') {
        runs.push({ text: node.value, markable });
        places.push({ node, parent, trail });
      } else if (node.type === 'element') {
        const separate = BLOCKS.has(node.tagName) || node.tagName === 'br';
        if (separate) gap();
        read(node, [...trail, node], markable && !NEVER_MARKED.has(node.tagName));
        if (separate) gap();
      }
    }
  };
  read(root, [], true);

  const waiting = marker.terms.map((term, index) => ({ term, index })).filter(({ index }) => !marker.isMarked(index));
  const marks = placeMarks(
    runs,
    waiting.map(({ term }) => term),
  );

  // The marks come back in reading order, so the runs, and the marks within each, stay in that order here.
  const inRun = new Map<number, typeof marks>();
  for (const mark of marks) inRun.set(mark.run, [...(inRun.get(mark.run) ?? []), mark]);
  const afterBlock = new Map<HastElement, { within: HastParent; terms: number[] }>();
  const insideItem = new Map<HastElement, number[]>();
  const loose: number[] = [];

  for (const [run, group] of inRun) {
    const place = places[run];
    if (!place) continue;
    const { node, parent, trail } = place;
    const pieces: HastNode[] = [];
    let done = 0;
    for (const mark of group) {
      const index = waiting[mark.concept]!.index;
      marker.setMarked(index);
      if (mark.start > done) pieces.push(text(node.value.slice(done, mark.start)));
      pieces.push(element(MARK, { term: index }, [text(node.value.slice(mark.start, mark.end))]));
      done = mark.end;

      const host = hostOf(trail, root);
      if (!host) loose.push(index);
      else if ('inside' in host) insideItem.set(host.inside, [...(insideItem.get(host.inside) ?? []), index]);
      else afterBlock.set(host.after, { within: host.within, terms: [...(afterBlock.get(host.after)?.terms ?? []), index] });
    }
    if (done < node.value.length) pieces.push(text(node.value.slice(done)));
    parent.children.splice(parent.children.indexOf(node), 1, ...pieces);
  }

  // Inside a paragraph the caller provides there is nowhere to put a note: the caller places it.
  if (mode === 'inline') return;

  const notes = (terms: number[], placement: 'inline' | 'margin') => terms.map((term) => element(NOTE, { term, placement }));
  for (const [block, { within, terms }] of afterBlock) {
    within.children.splice(within.children.indexOf(block) + 1, 0, ...notes(terms, 'inline'));
    if (marker.margin) within.children.splice(within.children.indexOf(block), 0, ...notes(terms, 'margin'));
  }
  for (const [item, terms] of insideItem) {
    // After the item's own words, and before any list nested in it.
    const nested = item.children.findIndex((child) => child.type === 'element' && (child.tagName === 'ul' || child.tagName === 'ol'));
    item.children.splice(nested === -1 ? item.children.length : nested, 0, ...notes(terms, 'inline'));
    if (marker.margin) item.children.unshift(...notes(terms, 'margin'));
  }
  root.children.push(...notes(loose, 'inline'));
}

const wordsOf = (node: HastNode): string => (node.type === 'text' ? node.value : node.type === 'element' ? node.children.map(wordsOf).join('') : '');

/** Gives every section heading an id, and a quiet "Section 3 of 11" above it so a long article has landmarks. */
function labelSections(root: HastParent): void {
  const headings: { node: HastElement; parent: HastParent }[] = [];
  const find = (parent: HastParent) => {
    for (const node of parent.children) {
      if (node.type !== 'element') continue;
      // Both are drawn as an h2: see the components above.
      if (node.tagName === 'h1' || node.tagName === 'h2') headings.push({ node, parent });
      else find(node);
    }
  };
  find(root);

  const ids = sectionIds(headings.map(({ node }) => wordsOf(node)));
  headings.forEach(({ node, parent }, index) => {
    node.properties.id = ids[index];
    if (headings.length < 2) return;
    const label = element('p', { className: ['article__count'] }, [text(sectionLabel(index + 1, headings.length))]);
    parent.children.splice(parent.children.indexOf(node), 0, label);
  });
}

/** Curls the quotes in everything but code. A sentence is often split by a link or bold text, so each piece is told what came before it. */
function curlQuotes(root: HastParent): void {
  let previous = '';
  const visit = (parent: HastParent, verbatim: boolean) => {
    for (const node of parent.children) {
      if (node.type === 'text') {
        if (!verbatim) node.value = smartQuotes(node.value, previous);
        previous = node.value.at(-1) ?? previous;
      } else if (node.type === 'element') {
        const separate = BLOCKS.has(node.tagName) || node.tagName === 'br';
        if (separate) previous = '';
        visit(node, verbatim || VERBATIM.has(node.tagName));
        if (separate) previous = '';
      }
    }
  };
  visit(root, false);
}

/**
 * Renders edition text. With a `marker`, the first use of each of its concepts is marked: call this for the
 * pieces of one story in reading order, with the same marker, so that "first" means first in the story.
 *
 * It runs at once rather than when React draws the result, which is what lets a caller ask the marker
 * afterwards which concepts the text named.
 */
export function renderText(source: string, mode: Mode, marker?: TermMarker): ReactElement {
  const annotate = () => (tree: HastParent) => {
    if (marker) markTerms(tree, mode, marker);
    if (mode === 'article') labelSections(tree);
    curlQuotes(tree);
  };
  // Only light emphasis is kept outside an article, so stray Markdown cannot turn into headings or lists.
  const allowed: Options =
    mode === 'article'
      ? { remarkPlugins: [remarkGfm] }
      : { allowedElements: [...(mode === 'prose' ? ['p'] : []), ...INLINE_ELEMENTS, MARK, NOTE], unwrapDisallowed: true };
  return Markdown({
    ...allowed,
    children: mode === 'inline' ? source.replace(/\s*\n\s*/g, ' ') : source,
    rehypePlugins: [annotate],
    skipHtml: true,
    components: componentsFor(mode, marker),
  });
}

/** Paragraphs of briefing text. */
export function Prose({ text: source, className = '' }: { text: string; className?: string }) {
  return <div className={`prose ${className}`.trim()}>{renderText(source, 'prose')}</div>;
}

/** One run of text for use inside a paragraph the caller provides. */
export function Inline({ text: source }: { text: string }) {
  return renderText(source, 'inline');
}

/** A full article: headings, lists and tables. Each section heading is an h2 with its own id. */
export function Article({ markdown }: { markdown: string }) {
  return <div className="article">{renderText(markdown, 'article')}</div>;
}
