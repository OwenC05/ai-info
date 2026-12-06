import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { buildEditions } from './edition';
import { runIngest, type IngestResult } from './ingest';
import { describeError } from './lib/http';
import { explainApiError, MODELS, type ModelId } from './llm';
import { formatSummary, localDate, writeOutputs } from './report';

const USAGE = `Usage:
  pnpm ingest  [--hours <n>] [--only <id,id,...>] [--data-dir <dir>]
  pnpm edition [--publish] [--writer opus|sonnet|both] [--triage sonnet|haiku] [--fresh] [--reuse-selection] [--hours <n>] [--data-dir <dir>]

ingest: collect the candidate stories from every source.
  --hours     How far back to look (default 36)
  --only      Run just these sources (ids are listed in pipeline/sources.ts)
  --data-dir  Where output and caches are written (default ./data)

edition: choose the day's stories, read them in full and write the edition.
Stories that the editions published in the last nine days already covered are left out.
  --publish         Also save the edition to editions/<date>.json, where the reader app picks it up
  --writer           Which model writes it: opus (default), sonnet, or both for a side-by-side
  --triage           Which model chooses the stories: sonnet (default) or haiku
  --fresh            Collect candidates again even if today's list already exists
  --reuse-selection  Rewrite from the stories already chosen and read today (for tuning the writing)`;

const WRITERS: Record<string, ModelId[]> = {
  sonnet: ['claude-sonnet-5-5'],
  opus: ['claude-opus-5-5'],
  both: ['claude-sonnet-5-5', 'claude-opus-5-5'],
};

const TRIAGE_MODELS: Record<string, ModelId> = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
};

async function ingest(hours: number, dataDir: string, only?: string[]): Promise<IngestResult> {
  const result = await runIngest({ hours, dataDir, only });
  const files = await writeOutputs(result, dataDir);
  console.log(formatSummary(result));
  console.log(`\nWrote ${files.markdown}\n      ${files.json}`);
  return result;
}

async function loadCandidates(hours: number, dataDir: string, fresh: boolean): Promise<IngestResult> {
  const file = path.join(dataDir, 'candidates', `${localDate(new Date())}.json`);
  if (!fresh) {
    try {
      const result = JSON.parse(await readFile(file, 'utf8')) as IngestResult;
      console.log(`Using the candidates collected at ${new Date(result.generatedAt).toLocaleTimeString('en-GB')} (${file})`);
      return result;
    } catch {
      // No list for today yet: collect one.
    }
  }
  return ingest(hours, dataDir);
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      hours: { type: 'string', default: '36' },
      only: { type: 'string' },
      'data-dir': { type: 'string', default: 'data' },
      writer: { type: 'string', default: 'opus' },
      triage: { type: 'string', default: 'sonnet' },
      publish: { type: 'boolean', default: false },
      fresh: { type: 'boolean', default: false },
      'reuse-selection': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  const command = positionals[0];
  if (values.help || (command !== 'ingest' && command !== 'edition')) {
    console.log(USAGE);
    if (!values.help) process.exitCode = 1;
    return;
  }

  const hours = Number(values.hours);
  if (!Number.isFinite(hours) || hours <= 0) throw new Error(`--hours must be a positive number, got "${values.hours}"`);
  const dataDir = path.resolve(values['data-dir']);

  if (command === 'ingest') {
    const only = values.only
      ?.split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    const result = await ingest(hours, dataDir, only);
    if (result.sources.every((source) => !source.ok)) process.exitCode = 1;
    return;
  }

  const writers = WRITERS[values.writer];
  if (!writers) throw new Error(`--writer must be sonnet, opus or both, got "${values.writer}"`);
  const triageModel = TRIAGE_MODELS[values.triage];
  if (!triageModel) throw new Error(`--triage must be haiku or sonnet, got "${values.triage}"`);
  if (values.publish && writers.length !== 1) throw new Error('--publish needs one writer: the reader app shows a single edition a day');

  // The API key lives in .env, which is never committed. A key already in the environment wins.
  if (existsSync('.env')) process.loadEnvFile('.env');

  const candidates = await loadCandidates(hours, dataDir, values.fresh);
  if (candidates.items.length === 0) throw new Error('There are no candidates to choose from');

  const editionsDir = path.resolve('editions');
  const editions = await buildEditions({
    candidates,
    dataDir,
    triageModel,
    writers,
    publishDir: values.publish ? editionsDir : undefined,
    earlierEditionsDir: editionsDir,
    reuseSelection: values['reuse-selection'],
    log: (line) => console.log(line),
  });

  for (const { edition, markdown, published } of editions) {
    const cost = edition.usage.reduce((sum, usage) => sum + usage.costUsd, 0);
    console.log(
      `\n${MODELS[edition.writer].name}: ${edition.stories.length} stories (${edition.minutes.briefing} min) + deep dive ` +
        `(${edition.minutes.deepDive} min), $${cost.toFixed(2)} including triage\n  ${markdown}`,
    );
    if (published) console.log(`  Published to ${published}`);
    for (const warning of edition.warnings) console.log(`  Warning: ${warning}`);
  }
}

main().catch((err) => {
  console.error(`Error: ${explainApiError(err) ?? describeError(err)}`);
  process.exitCode = 1;
});
