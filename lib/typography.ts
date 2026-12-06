const OPENING_DOUBLE = '“';
const CLOSING_DOUBLE = '”';
const OPENING_SINGLE = '‘';
const APOSTROPHE = '’';

/** A quote mark opens when it starts the text or follows a space, an opening bracket, a dash or another opening quote. */
const OPENS_AFTER = /[\s([{–—/“‘-]/;

/**
 * Turns the straight quotes and apostrophes a model types into the curly ones a book uses.
 * Never give it code, a web address or Markdown source: only text the reader will see as prose.
 *
 * `previous` is the character that comes just before `text` in the same sentence, for callers that convert a
 * paragraph piece by piece (the text on either side of a link, for example). Leave it out for a whole string.
 */
export function smartQuotes(text: string, previous = ''): string {
  if (!text.includes('"') && !text.includes("'")) return text;
  let out = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (char !== '"' && char !== "'") {
      out += char;
      continue;
    }
    const before = out.at(-1) ?? previous;
    const after = text[index + 1] ?? '';
    const opens = (before === '' || OPENS_AFTER.test(before)) && !/\s/.test(after);
    if (char === '"') out += opens ? OPENING_DOUBLE : CLOSING_DOUBLE;
    // An apostrophe that stands for dropped digits or letters ('90s) curls the same way as a closing quote.
    else out += opens && !/\d/.test(after) ? OPENING_SINGLE : APOSTROPHE;
  }
  return out;
}
