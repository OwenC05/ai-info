import { describe, expect, it } from 'vitest';
import { extractMentions } from '../fetchers/digest-links';
import { parseFeed } from '../fetchers/feed';
import { findListedArticles } from '../fetchers/listing';
import { parseTldrIssue } from '../fetchers/tldr';

describe('parseFeed', () => {
  it('reads RSS, including CDATA and content:encoded', () => {
    const [entry] = parseFeed(`<?xml version="1.0"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel><title>Feed</title>
          <item>
            <title><![CDATA[Import AI 483: Google's self-healing datacenter]]></title>
            <link>https://importai.substack.com/p/import-ai-483</link>
            <pubDate>Mon, 30 Nov 2026 13:31:36 GMT</pubDate>
            <dc:creator><![CDATA[Jack Clark]]></dc:creator>
            <description><![CDATA[What else reaches back in time?]]></description>
            <content:encoded><![CDATA[<p>Welcome to Import AI.</p>]]></content:encoded>
          </item>
        </channel>
      </rss>`);
    expect(entry).toEqual({
      title: "Import AI 483: Google's self-healing datacenter",
      url: 'https://importai.substack.com/p/import-ai-483',
      publishedAt: new Date('2026-11-30T13:31:36Z'),
      summaryHtml: 'What else reaches back in time?',
      contentHtml: '<p>Welcome to Import AI.</p>',
      authors: ['Jack Clark'],
    });
  });

  it('reads Atom and picks the alternate link', () => {
    const entries = parseFeed(`<?xml version="1.0"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title type="html">Notes on Qwen 4</title>
          <link rel="self" href="https://example.com/feed/1.atom"/>
          <link rel="alternate" href="https://example.com/2026/qwen-4/"/>
          <published>2026-12-04T10:00:00Z</published>
          <summary type="html">&lt;p&gt;Short take.&lt;/p&gt;</summary>
          <author><name>Simon</name></author>
        </entry>
        <entry>
          <title>Only updated</title>
          <link href="https://example.com/2026/other/"/>
          <updated>2026-12-03T08:00:00Z</updated>
        </entry>
      </feed>`);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      title: 'Notes on Qwen 4',
      url: 'https://example.com/2026/qwen-4/',
      summaryHtml: '<p>Short take.</p>',
      authors: ['Simon'],
    });
    expect(entries[1]?.url).toBe('https://example.com/2026/other/');
    expect(entries[1]?.publishedAt?.toISOString()).toBe('2026-12-03T08:00:00.000Z');
  });

  it('handles a feed with a single item and one with none', () => {
    expect(parseFeed('<rss><channel><item><title>Solo</title><link>https://e.com/a</link></item></channel></rss>')).toHaveLength(1);
    expect(parseFeed('<rss><channel><title>Empty</title></channel></rss>')).toEqual([]);
  });

  it('rejects a page that is not a feed', () => {
    expect(() => parseFeed('<html><body>Not found</body></html>')).toThrow(/not an RSS or Atom feed/);
  });
});

describe('parseTldrIssue', () => {
  const issueUrl = 'https://tldr.tech/ai/2026-12-04';
  const html = `<main>
    <article><a class="font-bold" href="https://huggingface.co/blog/qwen4?utm_source=tldrai"><h3>Welcome Qwen 4: Cutting-edge intelligence on-device (14 minute read)</h3></a>
      <div class="newsletter-html">Qwen4-35B-A3B is a multimodal mixture-of-experts model.</div></article>
    <article><a href="https://aws.example.com/reinvent?utm_source=tldrai"><h3>The best of AWS re:Invent (Sponsor)</h3></a>
      <div class="newsletter-html">An advert.</div></article>
    <article><a href="https://tldr.tech/community"><h3>Join 5,000 builders in TLDR Community (&amp;lt;1 minute)</h3></a>
      <div class="newsletter-html">Self promotion.</div></article>
    <article><a href="https://x.com/SemiAnalysis_/status/1"><h3>Ultra Plans Worth More Than $10,000 a Month (1 minute read)</h3></a>
      <div class="newsletter-html">A <b>thread</b> on pricing.</div></article>
  </main>`;

  it('keeps the stories and drops sponsors and self-promotion', () => {
    const mentions = parseTldrIssue(html, issueUrl, new Date('2026-12-04T12:00:00Z'));
    expect(mentions.map((m) => m.title)).toEqual([
      'Welcome Qwen 4: Cutting-edge intelligence on-device',
      'Ultra Plans Worth More Than $10,000 a Month',
    ]);
    expect(mentions[0]).toMatchObject({
      url: 'https://huggingface.co/blog/qwen4',
      blurb: 'Qwen4-35B-A3B is a multimodal mixture-of-experts model.',
      issueUrl,
    });
    expect(mentions[1]?.blurb).toBe('A thread on pricing.');
  });
});

describe('extractMentions', () => {
  const issue = { issueUrl: 'https://www.latent.space/p/ainews-today', issueDate: new Date('2026-12-05T02:00:00Z') };

  it('keeps story links and skips social posts, images, plumbing and self-links', () => {
    const mentions = extractMentions(
      `<ul>
        <li><p><strong>Qwen 4 lands</strong>: weights are up on <a href="https://huggingface.co/Qwen/Qwen4-35B-A3B">Hugging Face</a>, per <a href="https://x.com/alibaba/status/1">@alibaba</a>.</p></li>
        <li><p>Read <a href="https://epoch.ai/eci?view=table&utm_source=substack">the Epoch Capabilities Index</a> for context.</p></li>
        <li><a href="https://www.latent.space/p/2026">our yearly review</a> and <a href="https://www.latent.space/subscribe">subscribe</a></li>
        <li><a href="https://substackcdn.com/image/fetch/pic.png"><img src="x.png"/></a></li>
        <li><a href="https://openai.com/">OpenAI said something today</a></li>
        <li>Paper: <a href="https://arxiv.org/abs/2612.04936">Copanion: a trustworthy research agent</a>
            (<a href="https://arxiv.org/pdf/2612.04936v1">pdf of the same paper</a>)</li>
      </ul>`,
      issue,
    );
    expect(mentions.map((m) => m.url)).toEqual([
      'https://huggingface.co/Qwen/Qwen4-35B-A3B',
      'https://epoch.ai/eci?view=table',
      'https://arxiv.org/abs/2612.04936',
    ]);
  });

  it('titles a link by its sentence when the link text says nothing', () => {
    const [mention] = extractMentions(
      '<p>Weights for the new model are up on <a href="https://huggingface.co/Qwen/Qwen4-35B-A3B">Hugging Face</a>.</p>',
      issue,
    );
    expect(mention?.title).toBe('Weights for the new model are up on Hugging Face.');
    expect(mention?.blurb).toBe('Weights for the new model are up on Hugging Face.');
  });

  it('keeps descriptive link text as the title', () => {
    const [mention] = extractMentions(
      '<p>Read more: <a href="https://example.org/post">Scaling laws for visual cortex models</a></p>',
      issue,
    );
    expect(mention?.title).toBe('Scaling laws for visual cortex models');
  });
});

describe('findListedArticles', () => {
  it('reads dates from <time> elements and ignores non-article links', () => {
    const articles = findListedArticles(
      `<a href="/news">All news</a>
       <a href="/news/grok-4-7"><span>Grok 4.7</span><time dateTime="2026-09-21">Sep 2026</time></a>
       <a href="/news/grok-4-7"><span>Company</span><span>Introducing Grok 4.7 for everyone</span></a>
       <a href="/careers/engineer">Jobs</a>
       <a href="https://other.example.com/news/elsewhere">Elsewhere</a>`,
      'https://x.ai/news',
      '/news/',
    );
    expect(articles).toEqual([
      {
        url: 'https://x.ai/news/grok-4-7',
        dateHint: new Date('2026-09-21T12:00:00Z'),
        label: 'CompanyIntroducing Grok 4.7 for everyone',
      },
    ]);
  });

  it('finds a printed date in the card around a link, and links hidden in comments', () => {
    const articles = findListedArticles(
      `<div class="grid">
         <div class="card">
           <a href="https://ai.meta.com/blog/muse-spark/"><img src="a.png"/></a>
           <div><a href="https://ai.meta.com/blog/muse-spark/">Introducing Muse Spark 1.1</a></div>
           <div>July 9, 2026</div>
         </div>
         <code><!-- <div class="card">
           <a aria-label="Read Scaling how we build and test advanced AI" href="https://ai.meta.com/blog/scaling-how-we-build/"></a>
           <p>April 08, 2026</p>
         </div> --></code>
         <a href="https://ai.meta.com/blog/?page=2">More</a>
       </div>`,
      'https://ai.meta.com/blog/',
      '/blog/',
    );
    expect(articles).toEqual([
      {
        url: 'https://ai.meta.com/blog/muse-spark/',
        dateHint: new Date('2026-07-09T12:00:00Z'),
        label: 'Introducing Muse Spark 1.1',
      },
      {
        url: 'https://ai.meta.com/blog/scaling-how-we-build/',
        dateHint: new Date('2026-04-08T12:00:00Z'),
        label: 'Scaling how we build and test advanced AI',
      },
    ]);
  });

  it('does not borrow a date that belongs to a neighbouring article', () => {
    const articles = findListedArticles(
      `<div class="row">
         <a href="/blog/first/">First post</a>
         <a href="/blog/second/">Second post</a>
         <span>June 29, 2026</span>
       </div>`,
      'https://ai.meta.com/blog/',
      '/blog/',
    );
    expect(articles.map((a) => a.dateHint)).toEqual([null, null]);
  });
});
