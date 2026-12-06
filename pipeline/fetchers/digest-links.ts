import * as cheerio from 'cheerio';
import { plainText, truncate } from '../lib/text';
import { cleanUrl, hostOf, urlKey } from '../lib/url';
import type { RawMention } from '../types';

const BLURB_MAX = 400;

/** Sites (and their subdomains) whose links are never the story itself: social posts and media. */
const SKIPPED_DOMAINS = [
  'x.com',
  'twitter.com',
  't.co',
  'reddit.com',
  'redd.it',
  'discord.gg',
  'discord.com',
  'linkedin.com',
  'facebook.com',
  'instagram.com',
  'threads.net',
  'tiktok.com',
  'youtube.com',
  'youtu.be',
  'spotify.com',
  'substackcdn.com',
  'news.smol.ai',
];
/** Exact hosts only: other *.substack.com and *.apple.com hosts are real publications. */
const SKIPPED_HOSTS = new Set(['substack.com', 'support.substack.com', 'on.substack.com', 'podcasts.apple.com', 'apps.apple.com']);

const MEDIA_PATH = /\.(?:png|jpe?g|gif|webp|svg|mp4|mp3)$/i;
const PLUMBING_PATH = /\/(?:subscribe|unsubscribe|account|signup|sign-up|login)(?:\/|$)/i;

/**
 * Roundups often hang a link on a word or two ("here", "Hugging Face", a repo name) or on a
 * bare URL. Those say nothing on their own, so the surrounding sentence is used instead.
 */
function isUninformativeAnchor(text: string): boolean {
  return /^https?:\/\//i.test(text) || text.split(/\s+/).length < 3;
}

function isSkippedHost(host: string): boolean {
  return SKIPPED_HOSTS.has(host) || SKIPPED_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/**
 * The outbound story links in one issue of a link-digest newsletter, each with the
 * sentence or bullet the newsletter wrote about it.
 */
export function extractMentions(html: string, issue: { issueUrl: string; issueDate: Date | null }): RawMention[] {
  if (!html) return [];
  const $ = cheerio.load(html);
  const selfHost = hostOf(issue.issueUrl);
  const seen = new Set<string>();
  const mentions: RawMention[] = [];

  for (const el of $('a[href]').toArray()) {
    const anchor = $(el);
    const url = cleanUrl(anchor.attr('href') ?? '', issue.issueUrl);
    if (!url) continue;

    const host = hostOf(url);
    const { pathname, search } = new URL(url);
    const isBareHomepage = pathname === '/' && !search;
    if (host === selfHost || isSkippedHost(host) || isBareHomepage) continue;
    if (MEDIA_PATH.test(pathname) || PLUMBING_PATH.test(pathname)) continue;

    const key = urlKey(url);
    if (seen.has(key)) continue;

    const anchorText = plainText(anchor.text());
    if (!anchorText) continue; // image-only links

    const blurb = truncate(plainText(anchor.closest('li, p, blockquote, td').text()) || anchorText, BLURB_MAX);
    const title = isUninformativeAnchor(anchorText) ? truncate(blurb, 100) : anchorText;

    seen.add(key);
    mentions.push({ url, title, blurb, issueUrl: issue.issueUrl, issueDate: issue.issueDate });
  }
  return mentions;
}
