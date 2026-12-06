import * as cheerio from 'cheerio';
import { fetchText } from '../lib/http';
import { plainText, truncate } from '../lib/text';
import { cleanUrl, hostOf } from '../lib/url';
import type { FetchContext, FetchResult, RawMention } from '../types';
import { parseFeed } from './feed';

const BLURB_MAX = 500;
const MAX_ISSUES = 5;
const READ_TIME_SUFFIX = /\s*\((?:<\s*)?\d+\s+minutes?(?:\s+read)?\)\s*$/i;
const TLDR_HOSTS = new Set(['tldr.tech', 'tldrnewsletter.com']);

/**
 * TLDR's feed only lists issues; the stories live on each issue page as
 * `<article><a href><h3>Headline (N minute read)</h3></a><div class="newsletter-html">summary</div></article>`.
 */
export function parseTldrIssue(html: string, issueUrl: string, issueDate: Date | null): RawMention[] {
  const $ = cheerio.load(html);
  const mentions: RawMention[] = [];
  for (const el of $('article').toArray()) {
    const article = $(el);
    const heading = article.find('a[href] h3').first();
    const headline = plainText(heading.text());
    const url = cleanUrl(heading.closest('a').attr('href') ?? '', issueUrl);
    if (!headline || !url) continue;
    if (/\(sponsor\)/i.test(headline) || TLDR_HOSTS.has(hostOf(url))) continue;
    mentions.push({
      url,
      title: headline.replace(READ_TIME_SUFFIX, ''),
      blurb: truncate(plainText(article.find('.newsletter-html').first().text()), BLURB_MAX),
      issueUrl,
      issueDate,
    });
  }
  return mentions;
}

export async function fetchTldr(spec: { feedUrl: string }, ctx: FetchContext): Promise<FetchResult> {
  const issues = parseFeed(await fetchText(spec.feedUrl, { robots: 'feed' }))
    .filter((issue) => issue.url && issue.publishedAt && issue.publishedAt >= ctx.since)
    .slice(0, MAX_ISSUES);

  const mentions: RawMention[] = [];
  let lastError: unknown;
  let failed = 0;
  for (const issue of issues) {
    const issueUrl = cleanUrl(issue.url ?? '', spec.feedUrl);
    if (!issueUrl) continue;
    try {
      mentions.push(...parseTldrIssue(await fetchText(issueUrl), issueUrl, issue.publishedAt));
    } catch (err) {
      failed++;
      lastError = err;
    }
  }
  if (failed > 0 && failed === issues.length) throw lastError;
  if (issues.length > failed && mentions.length === 0) {
    throw new Error('Issue pages loaded but no stories were found; the page layout may have changed');
  }
  return { items: [], mentions, note: failed ? `${failed} of ${issues.length} issue pages failed` : undefined };
}
