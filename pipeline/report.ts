import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { IngestResult } from './ingest';
import { truncate } from './lib/text';
import type { Item, SourceKind } from './types';

const SECTIONS: [SourceKind, string][] = [
  ['lab', 'Frontier labs'],
  ['research', 'Research organisations'],
  ['papers', 'Papers'],
  ['analysis', 'Analysis and essays'],
  ['news', 'News'],
  ['community', 'Hacker News'],
  ['digest', 'Found only via newsletters'],
];

export const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'undated';

export function describeSignals(item: Item): string[] {
  const parts: string[] = [];
  const { hnPoints, hnComments, hfUpvotes } = item.signals;
  if (hnPoints !== undefined) parts.push(`HN ${hnPoints} pts, ${hnComments ?? 0} comments`);
  if (hfUpvotes !== undefined) parts.push(`HF ${hfUpvotes} upvotes`);
  // A Hacker News thread is already shown as points; no need to list it as a source too.
  const alsoIn = item.alsoSeenIn.filter((name) => !(name === 'Hacker News' && hnPoints !== undefined));
  if (alsoIn.length) parts.push(`also in ${alsoIn.join(', ')}`);
  if (item.mentions.length && item.kind !== 'digest') {
    parts.push(`linked by ${item.mentions.map((m) => m.sourceName).join(', ')}`);
  }
  return parts;
}

/** A readable listing of the candidates, for judging by eye what the sources produced. */
export function renderMarkdown(result: IngestResult): string {
  const lines = [
    `# Candidates, ${result.generatedAt.slice(0, 10)}`,
    '',
    `${result.items.length} items from the last ${result.hours} hours (since ${result.since}).`,
  ];
  for (const [kind, heading] of SECTIONS) {
    const items = result.items.filter((item) => item.kind === kind);
    if (!items.length) continue;
    lines.push('', `## ${heading} (${items.length})`, '');
    for (const item of items) {
      const meta = [item.sourceName, shortDate(item.publishedAt), ...describeSignals(item)].join(' · ');
      lines.push(`- **[${item.title.replace(/([[\]])/g, '\\$1')}](${item.url})** — ${meta}`);
      if (item.snippet) lines.push(`  > ${truncate(item.snippet, 240)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Rough size of the candidate list as model input (about four characters per token). */
function estimateTokens(items: Item[]): number {
  const chars = items.reduce(
    (sum, item) =>
      sum + item.title.length + item.snippet.length + item.mentions.reduce((n, m) => n + m.blurb.length, 0) + 80,
    0,
  );
  return Math.round(chars / 4);
}

export function formatSummary(result: IngestResult): string {
  const failed = result.sources.filter((s) => !s.ok);
  const counts = SECTIONS.map(([kind, heading]) => [heading, result.items.filter((i) => i.kind === kind).length] as const);
  const linked = result.items.filter((i) => i.mentions.length > 0);
  const linkedOnly = linked.filter((i) => i.kind === 'digest').length;

  const idWidth = Math.max(...result.sources.map((s) => s.id.length));
  const rows = result.sources.map((s) => {
    const status = s.ok ? 'ok  ' : 'FAIL';
    const counted = s.ok ? `${String(s.items).padStart(3)} items ${String(s.mentions).padStart(3)} links` : ' '.repeat(19);
    const detail = s.error ?? s.note ?? '';
    return `  ${status} ${s.id.padEnd(idWidth)}  ${counted}  ${String(s.ms).padStart(6)}ms  ${detail}`.trimEnd();
  });

  return [
    `Window: last ${result.hours}h (since ${result.since})`,
    '',
    ...rows,
    '',
    `Sources: ${result.sources.length - failed.length} ok, ${failed.length} failed`,
    `Candidates: ${result.items.length}`,
    ...counts.filter(([, n]) => n > 0).map(([heading, n]) => `  ${String(n).padStart(4)}  ${heading}`),
    `Linked by a newsletter: ${linked.length} (${linked.length - linkedOnly} matched to their original source, ${linkedOnly} known only via newsletters)`,
    `Low-vote papers left out: ${result.stats.papersDropped}`,
    `Missing descriptions filled from the page: ${result.stats.snippetsFilled} (${result.stats.snippetLookupsFailed} pages could not be read)`,
    `Rough size as model input: ~${estimateTokens(result.items).toLocaleString('en-US')} tokens`,
  ].join('\n');
}

export function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export async function writeOutputs(result: IngestResult, dataDir: string): Promise<{ json: string; markdown: string }> {
  const dir = path.join(dataDir, 'candidates');
  await mkdir(dir, { recursive: true });
  const stem = path.join(dir, localDate(new Date(result.generatedAt)));
  const files = { json: `${stem}.json`, markdown: `${stem}.md` };
  await writeFile(files.json, JSON.stringify(result, null, 2));
  await writeFile(files.markdown, renderMarkdown(result));
  return files;
}
