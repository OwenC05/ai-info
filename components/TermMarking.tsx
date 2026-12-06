import type { ReactElement, ReactNode } from 'react';
import type { Term } from '@/lib/terms';
import { Note, type NotePage } from './Notes';
import { renderText, type TermMarker } from './Prose';
import { TermMark, TermNote } from './TermNote';

/**
 * Marks the concepts of one story or one deep dive in its text, and keeps count of which ones the text named.
 *
 * Render the pieces of the text through it in reading order. Each concept is marked once, at its first use, with
 * its explanation next to that paragraph. Afterwards `marked` and `unnamed` say what is left for the caller to show.
 */
export class TermMarking implements TermMarker {
  /** The concepts the text named, in the order it first uses them. */
  readonly marked: Term[] = [];

  /**
   * @param scope Tells this piece's notes from those of the other pieces on the page: "story-3".
   * @param margin Whether each note also gets a copy placed before its paragraph, for the margin of a wide screen.
   */
  constructor(
    readonly terms: readonly Term[],
    private readonly scope: string,
    private readonly page: NotePage,
    readonly margin = false,
  ) {}

  /** The concepts this piece explains that its text never names. They have no mark, so they are listed instead. */
  get unnamed(): Term[] {
    return this.terms.filter((term) => term.listed && !this.marked.includes(term));
  }

  isMarked(index: number): boolean {
    const term = this.terms[index];
    return term === undefined || this.marked.includes(term);
  }

  setMarked(index: number): void {
    const term = this.terms[index];
    if (term) this.marked.push(term);
  }

  private noteId(term: Term): string {
    return `${this.scope}-${term.id}`;
  }

  /** The first place in the page to explain a concept carries the id that the glossary and later editions link to. */
  private markId(term: Term): string {
    return term.anchored ? term.id : `${this.noteId(term)}-mark`;
  }

  renderMark(index: number, words: ReactNode): ReactNode {
    const term = this.terms[index];
    if (!term) return words;
    return (
      <TermMark id={this.markId(term)} note={this.noteId(term)} fresh={term.origin === null} linked={term.anchored}>
        {words}
      </TermMark>
    );
  }

  renderNote(index: number, placement: 'inline' | 'margin'): ReactNode {
    const term = this.terms[index];
    return term ? this.note(term, placement) : null;
  }

  /** A marked term's explanation: the one that opens after its paragraph, or the copy for the margin. */
  note(term: Term, placement: 'inline' | 'margin'): ReactElement {
    return (
      <TermNote
        key={`${placement}-${term.id}`}
        placement={placement}
        note={this.noteId(term)}
        mark={this.markId(term)}
        closeLabel={`Close the note on ${term.term}`}
      >
        <dl className="notes">
          <Note term={term} page={this.page} />
        </dl>
      </TermNote>
    );
  }

  /** Paragraphs of briefing text, each followed by the notes for the terms it introduces. */
  prose(source: string): ReactElement {
    return <div className="prose">{renderText(source, 'prose', this)}</div>;
  }

  /**
   * One run of text for a paragraph the caller provides. A note cannot go inside that paragraph,
   * so the notes for the terms it introduces are handed back for the caller to put after it.
   */
  inline(source: string): { text: ReactElement; notes: ReactElement[] } {
    const before = this.marked.length;
    const rendered = renderText(source, 'inline', this);
    return { text: rendered, notes: this.marked.slice(before).map((term) => this.note(term, 'inline')) };
  }

  /** A full article. */
  article(markdown: string): ReactElement {
    return <div className="article">{renderText(markdown, 'article', this)}</div>;
  }
}
