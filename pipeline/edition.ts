import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dropCovered, loadCovered } from './covered';
import type { IngestResult } from './ingest';
import { anchorConcepts } from './lib/anchor';
import { glossaryKey, mergeConcepts, type Concept } from './lib/glossary';
import { countWords, INTRO_WORD_LIMIT, paragraphLengths, shortenIntro } from './lib/prose';
import { plainText } from './lib/text';
import { hostOf } from './lib/url';
import { describeUsage, MODELS, type CallUsage, type ModelId } from './llm';
import {
  BRIEFING_LIMITS,
  DEEP_DIVE_LIMITS,
  isWritable,
  readStories,
  readStory,
  sourceName,
  type SourceMaterial,
  type StoryMaterial,
} from './read';
import { localDate } from './report';
import { runTriage } from './triage';
import { writeBriefing, writeDeepDive, type BriefingOutput, type DeepDiveOutput } from './write';

/** Technical prose on a phone is read more slowly than the usual 230 to 250 words a minute. */
const WORDS_PER_MINUTE = 200;

export type { Concept };

export interface EditionLink {
  name: string;
  /** The title of the article or page, to tell apart several sources from the same publication. Absent in early editions. */
  title?: string;
  url: string;
  /** Whether the writer had the page's text, or only a summary of it. */
  read: boolean;
}

export interface EditionStory {
  headline: string;
  whatHappened: string;
  whyItMatters: string;
  background: Concept[];
  caveat: string;
  sources: EditionLink[];
}

/** A question that tests whether the reader kept something from an edition. Shown at the top of the next one. */
export interface RecallPrompt {
  question: string;
  answer: string;
}

export interface EditionDeepDive {
  title: string;
  standfirst: string;
  /** Markdown, with a "## " heading for each section. */
  body: string;
  takeaways: string[];
  background: Concept[];
  sources: EditionLink[];
}

export interface Edition {
  date: string;
  generatedAt: string;
  writer: ModelId;
  intro: string;
  stories: EditionStory[];
  deepDive: EditionDeepDive;
  alsoNotable: { title: string; url: string; source: string; note: string }[];
  /** Every concept explained today, once each, for the glossary. */
  glossary: Concept[];
  minutes: { briefing: number; deepDive: number };
  /** Two to four questions on this edition's content, for the next edition to ask. Absent in early editions. */
  recall?: RecallPrompt[];
  usage: CallUsage[];
  warnings: string[];
}

/** What triage chose and what was read for it: everything a writer needs, saved so the writing can be redone alone. */
export interface Materials {
  date: string;
  today: string;
  briefing: StoryMaterial[];
  deepDive: StoryMaterial;
  alsoNotable: Edition['alsoNotable'];
  usage: CallUsage[];
  warnings: string[];
}

const minutes = (words: number) => Math.max(1, Math.round(words / WORDS_PER_MINUTE));

/** The next edition asks at least two questions and at most four; with fewer to offer, the app asks its own. */
const RECALL_AT_LEAST = 2;
const RECALL_AT_MOST = 4;

/**
 * The questions the next edition will ask about this one: the briefing's, then the deep dive's.
 * When the writers return more than four, the deep dive keeps one place and the rest go to the briefing.
 */
export function chooseRecall(briefing: RecallPrompt[], deepDive: RecallPrompt[]): RecallPrompt[] | undefined {
  const asked = new Set<string>();
  const usable = (prompts: RecallPrompt[]) =>
    prompts
      .map(({ question, answer }) => ({ question: question.trim(), answer: answer.trim() }))
      .filter(({ question, answer }) => {
        const key = question.toLowerCase().replace(/\s+/g, ' ');
        if (!question || !answer || asked.has(key)) return false;
        asked.add(key);
        return true;
      });
  const fromBriefing = usable(briefing);
  const fromDeepDive = usable(deepDive);
  const kept = [...fromBriefing.slice(0, RECALL_AT_MOST - Math.min(1, fromDeepDive.length)), ...fromDeepDive].slice(0, RECALL_AT_MOST);
  return kept.length >= RECALL_AT_LEAST ? kept : undefined;
}

const DISCUSSION = 'Hacker News discussion';

/** Letters and figures only, in lower case: "Schneier.com", "schneier.com" and "https://www.schneier.com/" all compare equal. */
const bareWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/^(?:[a-z]+:\/\/)?(?:www\.)?/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * A source's title, when it tells the reader something its name does not. Several sources can share a
 * name ("TechCrunch" three times), and only the title tells them apart. There is none to show when the
 * source has no title, or when the title is the name, a part of the name, or the page's own address.
 */
function titleFor(source: SourceMaterial): string | undefined {
  const title = plainText(source.title);
  const said = bareWords(title);
  const repeats =
    ` ${bareWords(source.name)} `.includes(` ${said} `) || said === bareWords(source.url) || said === bareWords(source.url.split('/')[2] ?? '');
  return said === '' || repeats ? undefined : title;
}

function linksFor(sources: SourceMaterial[]): EditionLink[] {
  const links: EditionLink[] = sources.map((source) => {
    const title = titleFor(source);
    return { name: source.name, ...(title && { title }), url: source.url, read: source.text !== null };
  });
  const thread = sources.find((source) => source.signals.hnUrl && hostOf(source.url) !== 'news.ycombinator.com')?.signals.hnUrl;
  if (thread) links.push({ name: DISCUSSION, url: thread, read: false });
  return links;
}

export function assembleEdition(
  materials: Materials,
  written: { writer: ModelId; briefing: BriefingOutput; deepDive: DeepDiveOutput; usage: CallUsage[] },
  generatedAt: Date,
  log: (line: string) => void = () => {},
): Edition {
  const warnings = [...materials.warnings];

  // The writer is asked for one entry per story, by number; trust the numbers, not the order.
  const stories: EditionStory[] = [];
  const explained = new Set<string>();
  materials.briefing.forEach((material, index) => {
    const entry = written.briefing.stories.find((story) => story.story === index + 1);
    if (!entry) {
      warnings.push(`The writer returned nothing for story ${index + 1} ("${material.headline}")`);
      return;
    }
    // A concept is explained once, in the first story that uses it; the app points later uses back to that story.
    const background = entry.background.filter(({ term }) => {
      const key = glossaryKey(term);
      if (explained.has(key)) return false;
      explained.add(key);
      return true;
    });
    stories.push({
      headline: entry.headline,
      whatHappened: entry.whatHappened,
      whyItMatters: entry.whyItMatters,
      background: anchorConcepts(background, [entry.whatHappened, entry.whyItMatters]),
      caveat: entry.caveat,
      sources: linksFor(material.sources),
    });
  });

  const intro = shortenIntro(written.briefing.intro);
  const asked = countWords(written.briefing.intro);
  if (asked > INTRO_WORD_LIMIT) {
    const kept = countWords(intro);
    log(
      kept < asked
        ? `  The intro came back at ${asked} words; kept its first two sentences (${kept} words).`
        : `  The intro came back at ${asked} words in no more than two sentences, so it was kept whole.`,
    );
  }

  const { recall: deepDiveRecall, background: deepDiveBackground, ...deepDive } = written.deepDive;
  const recall = chooseRecall(written.briefing.recall, deepDiveRecall);
  const returned = written.briefing.recall.length + deepDiveRecall.length;
  if (!recall && returned > 0) log(`  Fewer than ${RECALL_AT_LEAST} usable recall questions came back (${returned} returned), so the edition has none.`);

  const background = anchorConcepts(deepDiveBackground, [deepDive.body]);
  return {
    date: materials.date,
    generatedAt: generatedAt.toISOString(),
    writer: written.writer,
    intro,
    stories,
    deepDive: { ...deepDive, background, sources: linksFor(materials.deepDive.sources) },
    alsoNotable: materials.alsoNotable,
    // An anchor belongs to the text it was found in, so the glossary carries the concept without it.
    glossary: mergeConcepts([...stories.flatMap((story) => story.background), ...background]).map(({ term, explanation }) => ({ term, explanation })),
    minutes: {
      briefing: minutes(
        countWords(intro, ...stories.flatMap((s) => [s.headline, s.whatHappened, s.whyItMatters, s.caveat, ...s.background.map((b) => b.explanation)])),
      ),
      deepDive: minutes(countWords(deepDive.standfirst, deepDive.body, ...deepDive.takeaways)),
    },
    ...(recall && { recall }),
    usage: [...materials.usage, ...written.usage],
    warnings,
  };
}

/** One line on what the edition's text came out as, for whoever is tuning the writer's prompts. */
export function describeEdition(edition: Edition): string {
  const concepts = [...edition.stories.flatMap((story) => story.background), ...edition.deepDive.background];
  const unmarked = concepts.filter((concept) => !concept.anchor).map((concept) => concept.term);
  const paragraphs = paragraphLengths(edition.deepDive.body);
  return [
    `intro ${countWords(edition.intro)} words`,
    `${concepts.length - unmarked.length} of ${concepts.length} concepts marked in the text${unmarked.length ? ` (not named there: ${unmarked.join(', ')})` : ''}`,
    `deep dive ${paragraphs.length} paragraphs, longest ${Math.max(0, ...paragraphs)} words`,
    `${edition.recall?.length ?? 0} recall questions`,
  ].join('; ');
}

/** One source to a row, as the app lists them: the name, the title where there is one, and whether the writer had the page itself. */
const renderSources = (links: EditionLink[]): string[] => [
  'Sources:',
  '',
  ...links.map((link) => {
    const title = link.title ? `: ${link.title}` : '';
    return `- [${link.name}](${link.url})${title}${link.read || link.name === DISCUSSION ? '' : ' (not read in full)'}`;
  }),
  '',
];

export function renderEdition(edition: Edition, today: string): string {
  const total = edition.usage.reduce((sum, usage) => sum + usage.costUsd, 0);
  const lines: string[] = [
    `# AI briefing: ${today}`,
    '',
    `_About ${edition.minutes.briefing + edition.minutes.deepDive} minutes: briefing ${edition.minutes.briefing}, deep dive ${edition.minutes.deepDive}. Written by ${MODELS[edition.writer].name}._`,
    '',
    edition.intro,
    '',
  ];

  edition.stories.forEach((story, index) => {
    lines.push(`## ${index + 1}. ${story.headline}`, '', story.whatHappened, '', `**Why it matters.** ${story.whyItMatters}`, '');
    for (const concept of story.background) lines.push(`> **Background: ${concept.term}.** ${concept.explanation}`, '');
    if (story.caveat) lines.push(`_Caveat: ${story.caveat}_`, '');
    lines.push(...renderSources(story.sources));
  });

  const dive = edition.deepDive;
  lines.push('---', '', `# Deep dive: ${dive.title}`, '', `_${dive.standfirst}_`, '', dive.body.trim(), '', '## To remember', '');
  for (const takeaway of dive.takeaways) lines.push(`- ${takeaway}`);
  lines.push('', ...renderSources(dive.sources));

  if (edition.alsoNotable.length > 0) {
    lines.push('---', '', '## Also worth knowing', '');
    for (const item of edition.alsoNotable) lines.push(`- [${item.title}](${item.url}) (${item.source}): ${item.note}`);
    lines.push('');
  }

  if (edition.glossary.length > 0) {
    lines.push('---', '', '## Glossary: explained today', '');
    for (const concept of edition.glossary) lines.push(`- **${concept.term}**: ${concept.explanation}`);
    lines.push('');
  }

  if (edition.recall && edition.recall.length > 0) {
    lines.push('---', '', '## Recall: for the next edition to ask', '');
    edition.recall.forEach((prompt, index) => lines.push(`${index + 1}. ${prompt.question}`, '', `   ${prompt.answer}`, ''));
  }

  lines.push('---', '', '## Run details', '');
  for (const usage of edition.usage) lines.push(`- ${describeUsage(usage)}`);
  lines.push(`- Total: $${total.toFixed(3)}`);
  for (const warning of edition.warnings) lines.push(`- Warning: ${warning}`);
  return `${lines.join('\n')}\n`;
}

const WRITER_SLUG: Record<ModelId, string> = {
  'claude-haiku-5-5': 'haiku',
  'claude-sonnet-5-5': 'sonnet',
  'claude-opus-5-5': 'opus',
};

export interface EditionOptions {
  candidates: IngestResult;
  dataDir: string;
  triageModel: ModelId;
  writers: ModelId[];
  /** Write again from the stories chosen and read on an earlier run today, instead of choosing afresh. */
  reuseSelection: boolean;
  /** Where the reader app looks for editions. When set, the edition is also saved there as <date>.json. */
  publishDir?: string;
  /** Where the editions already published are kept. When set, today's edition leaves out what they covered. */
  earlierEditionsDir?: string;
  log: (line: string) => void;
  now?: Date;
}

async function prepareMaterials(opts: EditionOptions, now: Date): Promise<Materials> {
  const date = localDate(now);
  const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const since = new Date(opts.candidates.since).toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: 'UTC' });

  // Each day's window overlaps the last one, and newsletters bring older stories back. What earlier
  // editions were written from is taken out here; the editor is told the rest of what the reader has had.
  const covered = opts.earlierEditionsDir ? await loadCovered(opts.earlierEditionsDir, date) : [];
  const { fresh, dropped } = dropCovered(opts.candidates.items, covered);
  if (dropped.length > 0) opts.log(`Left out ${dropped.length} candidates that earlier editions were written from.`);
  if (fresh.length === 0) throw new Error('Earlier editions already covered every candidate, so there is nothing new to choose from');

  opts.log(`Choosing stories from ${fresh.length} candidates with ${MODELS[opts.triageModel].name}...`);
  const { selection, usage } = await runTriage(fresh, {
    model: opts.triageModel,
    fallbackModel: opts.writers[0] ?? opts.triageModel,
    today,
    since: `${since} UTC`,
    covered,
  });
  for (const call of usage) opts.log(`  ${describeUsage(call)}`);

  opts.log(`Reading the sources for ${selection.briefing.length} briefing stories, ${selection.reserves.length} reserves and the deep dive...`);
  const [chosen, reserves, deepDive] = await Promise.all([
    readStories(selection.briefing, BRIEFING_LIMITS),
    readStories(selection.reserves, BRIEFING_LIMITS),
    readStory(selection.deepDive, DEEP_DIVE_LIMITS),
  ]);

  // A chosen story with nothing readable behind it gives its place to a reserve and is kept as a link.
  const unreadable = chosen.filter((story) => !isWritable(story));
  const standIns = reserves.filter(isWritable).slice(0, unreadable.length);
  const briefing = [...chosen.filter(isWritable), ...standIns];
  const warnings = [
    ...selection.warnings,
    ...unreadable.map((story) => `Left out of the briefing because nothing could be read: "${story.headline}" (${story.sources[0]?.unreadable ?? 'no text'})`),
  ];

  const describeRead = (story: StoryMaterial) => {
    const read = story.sources.filter((source) => source.text !== null);
    const chars = read.reduce((sum, source) => sum + (source.text?.length ?? 0), 0);
    const failed = story.sources.filter((source) => source.unreadable).map((source) => `${source.name}: ${source.unreadable}`);
    return `${read.length} of ${story.sources.length} sources read, ${chars.toLocaleString('en-US')} chars${failed.length ? `; ${failed.join('; ')}` : ''}`;
  };
  for (const story of briefing) opts.log(`  ${standIns.includes(story) ? 'RESERVE USED ' : ''}${story.headline} [${describeRead(story)}]`);
  for (const story of unreadable) opts.log(`  LEFT OUT ${story.headline} [${describeRead(story)}]`);
  opts.log(`  DEEP DIVE ${deepDive.headline} [${describeRead(deepDive)}]`);

  const asLink = (story: StoryMaterial, note: string): Edition['alsoNotable'][number] | undefined => {
    const first = story.sources[0];
    return first && { title: first.title, url: first.url, source: first.name, note };
  };
  return {
    date,
    today,
    briefing,
    deepDive,
    alsoNotable: [
      ...unreadable.map((story) => asLink(story, `${story.headline}. The source could not be read, so this is a link only.`)),
      ...reserves.filter((story) => !standIns.includes(story)).map((story) => asLink(story, `${story.headline}.`)),
      ...selection.alsoNotable.map(({ item, note }) => ({ title: item.title, url: item.url, source: sourceName(item), note })),
    ].filter((link) => link !== undefined),
    usage,
    warnings,
  };
}

/** Chooses, reads and writes today's edition, once per writer model, and saves each as JSON and Markdown. */
export async function buildEditions(opts: EditionOptions): Promise<{ edition: Edition; markdown: string; published?: string }[]> {
  const now = opts.now ?? new Date();
  const dir = path.join(opts.dataDir, 'editions');
  await mkdir(dir, { recursive: true });
  const materialsFile = path.join(dir, `${localDate(now)}.materials.json`);

  let materials: Materials | undefined;
  if (opts.reuseSelection) {
    try {
      materials = JSON.parse(await readFile(materialsFile, 'utf8')) as Materials;
      opts.log(`Reusing the stories chosen earlier (${materialsFile})`);
    } catch {
      opts.log('No earlier selection for today; choosing afresh.');
    }
  }
  if (!materials) {
    materials = await prepareMaterials(opts, now);
    await writeFile(materialsFile, JSON.stringify(materials, null, 2));
  }

  const results: { edition: Edition; markdown: string; published?: string }[] = [];
  for (const writer of opts.writers) {
    opts.log(`Writing with ${MODELS[writer].name}...`);
    const [briefing, deepDive] = await Promise.all([
      writeBriefing(materials.briefing, { model: writer, today: materials.today }),
      writeDeepDive(materials.deepDive, { model: writer, today: materials.today }),
    ]);
    for (const call of [briefing.usage, deepDive.usage]) opts.log(`  ${describeUsage(call)}`);

    const edition = assembleEdition(
      materials,
      { writer, briefing: briefing.data, deepDive: deepDive.data, usage: [briefing.usage, deepDive.usage] },
      now,
      opts.log,
    );
    opts.log(`  ${describeEdition(edition)}`);
    const stem = path.join(dir, `${materials.date}.${WRITER_SLUG[writer]}`);
    await writeFile(`${stem}.json`, JSON.stringify(edition, null, 2));
    await writeFile(`${stem}.md`, renderEdition(edition, materials.today));

    let published: string | undefined;
    if (opts.publishDir) {
      await mkdir(opts.publishDir, { recursive: true });
      published = path.join(opts.publishDir, `${materials.date}.json`);
      await writeFile(published, `${JSON.stringify(edition, null, 2)}\n`);
    }
    results.push({ edition, markdown: `${stem}.md`, published });
  }
  return results;
}
