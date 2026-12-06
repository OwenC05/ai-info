import type { Concept } from './glossary';

/** Stands in for text the reader app cannot mark. No writer types it, and it is not part of a word. */
const BLANK = '\u0000';
const blank = (text: string) => BLANK.repeat(text.length);

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const CODE_SPAN = /(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g;
/** `[text](address)`, `[text][reference]` and the same with a leading `!` for an image. */
const LINK = /!?\[(?:[^[\]\n]|\[[^[\]\n]*\])*\](?:\((?:[^()\n]|\([^()\n]*\))*\)|\[[^[\]\n]*\])/g;
const WEB_ADDRESS = /https?:\/\/[^\s<>]+/g;

/**
 * The same Markdown with headings, code and links blanked out, character for character, so that a
 * position in the result is the same position in the original. What is left is the running text
 * the reader app can mark.
 */
export function markableText(markdown: string): string {
  let fence: string | undefined;
  const lines = markdown.split('\n').map((line) => {
    const marker = FENCE.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = undefined;
      return blank(line);
    }
    if (marker) {
      fence = marker;
      return blank(line);
    }
    return HEADING.test(line) ? blank(line) : line;
  });
  return lines.join('\n').replace(CODE_SPAN, blank).replace(LINK, blank).replace(WEB_ADDRESS, blank);
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const isWordChar = (char: string | undefined) => char !== undefined && WORD_CHAR.test(char);

/** Whether `phrase` occurs in `text` as whole words, not starting or ending partway through one. */
function occursWhole(text: string, phrase: string): boolean {
  for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) {
    const cutsStart = isWordChar(phrase[0]) && isWordChar(text[at - 1]);
    const cutsEnd = isWordChar(phrase.at(-1)) && isWordChar(text[at + phrase.length]);
    if (!cutsStart && !cutsEnd) return true;
  }
  return false;
}

const BRACKETED = /\(([^)]*)\)/g;

/** The ways a glossary term may be written in a sentence: whole, without its bracketed part, or as the bracketed part alone. */
function termForms(term: string): string[] {
  return [term, term.replace(BRACKETED, ' '), ...[...term.matchAll(BRACKETED)].map((match) => match[1] ?? '')];
}

/** Hyphens and spaces are interchangeable between the words of a term: "mixture of experts", "mixture-of-experts". */
const WORD_BREAK = /[\s‐-–-]+/;
/** The same in the text, except that a term does not run across a line break. */
const GAP = '[ \\t\\u00A0\\u2010-\\u2013-]+';
const NOT_AFTER_WORD = '(?<![\\p{L}\\p{N}])';
const NOT_BEFORE_WORD = '(?![\\p{L}\\p{N}])';

const escapeChar = (char: string) => (/[\\^$.*+?()[\]{}|/]/.test(char) ? `\\${char}` : char);

/**
 * A word matches in either case, unless it has a capital after its first letter. Those are
 * abbreviations and names ("IS", "MoE", "KV"), and matching them loosely would find "IS" in "is".
 */
function wordPattern(word: string): string {
  const chars = [...word];
  const letters = chars.filter((char) => char.toLowerCase() !== char.toUpperCase());
  const keepCase = letters.slice(1).some((char) => char !== char.toLowerCase());
  return chars
    .map((char) => {
      if (char === "'" || char === '’') return "['’]";
      const lower = char.toLowerCase();
      const upper = char.toUpperCase();
      const hasCase = lower !== upper && lower.length === 1 && upper.length === 1;
      return hasCase && !keepCase ? `[${lower}${upper}]` : escapeChar(char);
    })
    .join('');
}

/** Finds a term however it is cased, hyphenated or pluralised, on word boundaries. */
function loosePattern(form: string): RegExp | undefined {
  const words = form.split(WORD_BREAK).filter(Boolean);
  const first = words[0];
  const last = words.at(-1);
  // A single character ("Q", or the "p" left of "p(doom)") would match all over the text.
  if (!first || !last || words.join('').length < 2) return undefined;

  // The text may use the plural of a term or the singular: "material weaknesses", "a sparse autoencoder".
  let plural = '';
  if (isWordChar(last.at(-1))) {
    plural = `(?:e?s)?${NOT_BEFORE_WORD}`;
    if (last.length > 3 && /[^s]s$/.test(last)) words[words.length - 1] = last.slice(0, -1);
  }
  const start = isWordChar([...first][0]) ? NOT_AFTER_WORD : '';
  return new RegExp(`${start}${words.map(wordPattern).join(GAP)}${plural}`, 'u');
}

/** The earliest match of any pattern, and the longest of those that start in the same place. */
function firstUse(text: string, patterns: RegExp[]): string | undefined {
  let best: RegExpExecArray | undefined;
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match && (!best || match.index < best.index || (match.index === best.index && match[0].length > best[0].length))) best = match;
  }
  return best?.[0];
}

/** The app marks the anchor as something to tap. Past these limits it would be marking a sentence, not a term. */
export const ANCHOR_MAX_CHARACTERS = 60;
export const ANCHOR_MAX_WORDS = 6;

const isTooLong = (anchor: string) => anchor.length > ANCHOR_MAX_CHARACTERS || anchor.split(/\s+/).length > ANCHOR_MAX_WORDS;

/**
 * The words in `texts` that the reader app should mark for a concept, or undefined when the texts
 * never name it. `texts` are searched in the order given: for a story, what happened and then why
 * it matters; for the deep dive, its body.
 *
 * The writer's own anchor is kept when it is in the running text exactly as given. Otherwise the
 * first place the term is used becomes the anchor, in the words found there. An anchor that is too
 * long to be a term is set aside as if the writer had given none, even when the text has it.
 */
export function findAnchor(concept: Concept, texts: string[]): string | undefined {
  const markable = texts.map(markableText);
  // A writer may copy the emphasis marks around a term; the app sees the words without them.
  const copied = concept.anchor?.replace(/[*`]/g, '').trim() ?? '';
  const given = isTooLong(copied) ? '' : copied;
  if (given && !given.includes('\n') && markable.some((text) => occursWhole(text, given))) return given;

  const patterns = [...new Set([given, ...termForms(concept.term)])].map(loosePattern).filter((pattern) => pattern !== undefined);
  for (const text of markable) {
    const found = firstUse(text, patterns);
    if (found) return found;
  }
  return undefined;
}

/** Each concept with an anchor the app can find in `texts`, or with none. */
export function anchorConcepts(concepts: Concept[], texts: string[]): Concept[] {
  return concepts.map(({ term, explanation, anchor }) => {
    const found = findAnchor({ term, explanation, anchor }, texts);
    return found ? { term, explanation, anchor: found } : { term, explanation };
  });
}
