import * as cheerio from 'cheerio';

const NOISE = 'script, style, noscript, template, svg, iframe, nav, footer, aside, form, button, dialog, .ltx_bibliography';
const CONTAINERS = 'article, main, [role="main"]';
const BLOCKS = 'h1, h2, h3, h4, p, li, blockquote, pre, tr';

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Many news sites carry the whole article as `articleBody` in their structured data. */
function structuredDataBody($: cheerio.CheerioAPI): string {
  let best = '';
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
    } else if (typeof node === 'object' && node !== null) {
      for (const [key, value] of Object.entries(node)) {
        if (key === 'articleBody' && typeof value === 'string') {
          if (value.length > best.length) best = value;
        } else {
          visit(value);
        }
      }
    }
  };
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      visit(JSON.parse($(el).text()));
    } catch {
      // Malformed structured data is common and not worth failing over.
    }
  }
  return best
    .split(/\n+/)
    .map(squash)
    .filter(Boolean)
    .join('\n\n');
}

/**
 * The readable body of an article page as plain text: paragraphs separated by blank lines,
 * headings marked with "## ", list items with "- ". Returns '' when the page has no article
 * text in its HTML (pages drawn by script, paywalls, files).
 */
export function extractArticleText(html: string): string {
  const $ = cheerio.load(html);
  const fromStructuredData = structuredDataBody($);
  $(NOISE).remove();

  const paragraphChars = (el: cheerio.Cheerio<any>) =>
    el
      .find('p')
      .toArray()
      .reduce((sum, p) => sum + squash($(p).text()).length, 0);

  // The article is the container holding the most paragraph text; a page may have several
  // <article> elements (related-post cards) around the real one.
  let container: cheerio.Cheerio<any> = $('body').length ? $('body') : $.root();
  let most = 0;
  for (const el of $(CONTAINERS).toArray()) {
    const chars = paragraphChars($(el));
    if (chars > most) {
      most = chars;
      container = $(el);
    }
  }

  const blocks: string[] = [];
  for (const el of container.find(BLOCKS).toArray()) {
    const node = $(el);
    if (node.find(BLOCKS).length > 0) continue; // only innermost blocks, so nothing is read twice
    const tag = el.tagName.toLowerCase();
    const text =
      tag === 'tr'
        ? node
            .find('th, td')
            .toArray()
            .map((cell) => squash($(cell).text()))
            .filter(Boolean)
            .join(' | ')
        : squash(node.text());
    if (!text || text === blocks.at(-1)) continue;
    // A list item that is nothing but a link is a topic tag, archive index or related post.
    if (tag === 'li' && squash(node.find('a').text()) === text) continue;
    blocks.push(/^h\d$/.test(tag) ? `## ${text}` : tag === 'li' ? `- ${text}` : text);
  }
  // Headings left with nothing under them ("Keep reading", "Author") once their links are gone.
  const isHeading = (block: string | undefined) => block === undefined || block.startsWith('## ');
  const fromPage = blocks.filter((block, index) => !(isHeading(block) && isHeading(blocks[index + 1]) && index > 0)).join('\n\n');

  return fromPage.length >= fromStructuredData.length * 0.6 ? fromPage : fromStructuredData;
}

/** Cuts text at a paragraph break at or before `maxChars`. */
export function clipText(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false };
  const cut = text.lastIndexOf('\n\n', maxChars);
  return { text: text.slice(0, cut > maxChars * 0.5 ? cut : maxChars).trimEnd(), truncated: true };
}
