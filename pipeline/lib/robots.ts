/** One "User-agent: ..." block of a robots.txt file and the rules under it. */
export interface RobotsGroup {
  /** Lower-cased agent names the block applies to; "*" means everyone. */
  agents: string[];
  rules: { allow: boolean; pattern: string }[];
  /** A "Content-Signal: ai-input=yes|no" line in the block, if any. */
  aiInput: boolean | null;
}

export type RobotsVerdict = 'allowed' | 'excluded' | 'ai-excluded';

export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | undefined;
  let lastLineWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === 'user-agent') {
      // Consecutive User-agent lines share the rules that follow them.
      if (!current || !lastLineWasAgent) {
        current = { agents: [], rules: [], aiInput: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastLineWasAgent = true;
      continue;
    }
    if (!current) continue;
    if (field === 'allow' || field === 'disallow') {
      // An empty Disallow means "nothing is disallowed".
      if (value) current.rules.push({ allow: field === 'allow', pattern: value });
      lastLineWasAgent = false;
    } else if (field === 'content-signal') {
      const signal = value.match(/\bai-input\s*=\s*(yes|no)\b/i)?.[1];
      if (signal) current.aiInput = signal.toLowerCase() === 'yes';
      lastLineWasAgent = false;
    }
  }
  return groups;
}

/** robots.txt patterns: "*" matches anything, a trailing "$" anchors the end, otherwise it is a prefix. */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`).test(path);
}

function pathAllowed(groups: RobotsGroup[], path: string): boolean {
  // The longest matching rule decides; Allow wins a tie.
  let best: { allow: boolean; length: number } | undefined;
  for (const { allow, pattern } of groups.flatMap((group) => group.rules)) {
    if (!matches(pattern, path)) continue;
    if (!best || pattern.length > best.length || (pattern.length === best.length && allow)) {
      best = { allow, length: pattern.length };
    }
  }
  return best?.allow ?? true;
}

/**
 * What a site's robots.txt says about fetching `path` (path plus query string).
 *
 * `agents` are the names this program answers to. A block naming one of them is the site's
 * decision about programs like this one and always applies. The catch-all "*" block is aimed
 * at search crawlers; `honorCatchAll` says whether to follow it too. It is followed for pages,
 * and not for feeds, which sites publish for programs to fetch and often hide from crawlers.
 */
export function robotsVerdict(groups: RobotsGroup[], path: string, agents: string[], honorCatchAll: boolean): RobotsVerdict {
  const named = groups.filter((group) => group.agents.some((agent) => agents.includes(agent)));
  const catchAll = groups.filter((group) => group.agents.includes('*'));

  // A statement about use as AI input applies whichever block it sits in.
  const signal = (named.length > 0 ? named : catchAll).map((group) => group.aiInput).find((value) => value !== null);
  if (signal === false) return 'ai-excluded';

  if (named.length > 0) return pathAllowed(named, path) ? 'allowed' : 'ai-excluded';
  if (honorCatchAll && !pathAllowed(catchAll, path)) return 'excluded';
  return 'allowed';
}
