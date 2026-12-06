import { describe, expect, it } from 'vitest';
import { parseRobots, robotsVerdict } from '../lib/robots';

const AGENTS = ['ai-info-reader', 'claude-user'];
const verdict = (robots: string, path: string, honorCatchAll = true) => robotsVerdict(parseRobots(robots), path, AGENTS, honorCatchAll);

describe('robots.txt', () => {
  it('stays out of a site that turns AI assistants away, feeds included', () => {
    const robots = `
      User-agent: GPTBot
      User-agent: Claude-User   # user-directed fetches
      User-agent: ClaudeBot
      Disallow: /

      User-agent: *
      Disallow: /wp-admin/
    `;
    expect(verdict(robots, '/article/2602472-openai-solved-a-huge-problem/')).toBe('ai-excluded');
    expect(verdict(robots, '/ai/feed/', false)).toBe('ai-excluded');
  });

  it('does not treat a block on training crawlers as a block on this reader', () => {
    const robots = 'User-agent: ClaudeBot\nUser-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /search/\n';
    expect(verdict(robots, '/2026/12/04/some-story/')).toBe('allowed');
    expect(verdict(robots, '/search/?q=ai')).toBe('excluded');
  });

  it('follows the catch-all rules for pages but not for feeds', () => {
    const robots = 'User-agent: *\nDisallow: /feed/\nDisallow: /private\n';
    expect(verdict(robots, '/feed/', true)).toBe('excluded');
    expect(verdict(robots, '/feed/', false)).toBe('allowed');
    expect(verdict(robots, '/news/story', true)).toBe('allowed');
  });

  it('lets the rules written for this kind of agent override the catch-all', () => {
    const robots = 'User-agent: *\nDisallow: /\n\nUser-agent: claude-user\nAllow: /sp/\nDisallow: /\n';
    expect(verdict(robots, '/sp/page')).toBe('allowed');
    expect(verdict(robots, '/news/page')).toBe('ai-excluded');
  });

  it('applies the longest matching rule, with wildcards and end anchors', () => {
    const robots = 'User-agent: *\nDisallow: /users/*/comments\nDisallow: /*.pdf$\nAllow: /users/public/comments\nDisallow:\n';
    expect(verdict(robots, '/users/42/comments')).toBe('excluded');
    expect(verdict(robots, '/users/public/comments')).toBe('allowed');
    expect(verdict(robots, '/papers/x.pdf')).toBe('excluded');
    expect(verdict(robots, '/papers/x.pdf?download=1')).toBe('allowed');
  });

  it('honours a statement about use as AI input wherever it appears', () => {
    expect(verdict('User-agent: *\nContent-Signal: ai-train=no, search=yes, ai-input=no\nAllow: /\n', '/post', false)).toBe('ai-excluded');
    expect(verdict('User-agent: *\nAllow: /\nContent-Signal: ai-train=yes, search=yes, ai-input=yes\n', '/news')).toBe('allowed');
  });

  it('asks nothing when there are no rules', () => {
    expect(verdict('', '/anything')).toBe('allowed');
    expect(verdict('Sitemap: https://example.com/sitemap.xml\n', '/anything')).toBe('allowed');
  });
});
