// Writes three sample editions for working on the reader app, made from the newest published edition:
//
//   node scripts/make-sample-editions.mjs
//   EDITIONS_DIR=data/sample-editions pnpm dev
//
// One published edition cannot show what several days look like: an archive with more than one row, terms the
// reader has met before, questions about yesterday. The samples can. They reuse real text, so nothing here is
// news, and they are written under data/, which git ignores.
//
//   newest date   every story, with the fields the pipeline writes today (anchor, recall, a short intro)
//   one day back  three of the stories, with the same fields
//   two days back two other stories in the shape of an early edition (no anchor, no recall, a long intro)
//
// Some concepts on the newest date were explained on the two earlier days and some were not, so both cases show.
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SOURCE_DIR = path.resolve('editions');
const OUT_DIR = path.resolve('data/sample-editions');

const glossaryKey = (term) =>
  term
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s$/, '');

const daysBefore = (date, days) => new Date(Date.parse(`${date}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** The ways a term may be written in running text: "Mixture of experts (MoE)" as the phrase or as "MoE". */
function waysToWrite(term) {
  const short = /\(([^)]+)\)/.exec(term)?.[1];
  const plain = term.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  return [plain, plain.replace(/-/g, ' '), plain.replace(/ /g, '-'), short].filter(Boolean);
}

/** Adds `anchor`, the exact words in the text where the concept is first named. Left out when it is not named. */
function withAnchors(concepts, text) {
  return concepts.map((concept) => {
    const { anchor: _old, ...rest } = concept;
    let first = null;
    for (const way of waysToWrite(concept.term)) {
      const at = text.toLowerCase().indexOf(way.toLowerCase());
      if (at !== -1 && (first === null || at < first.at)) first = { at, length: way.length };
    }
    return first ? { ...rest, anchor: text.slice(first.at, first.at + first.length) } : rest;
  });
}

const withoutAnchors = (concepts) => concepts.map(({ anchor: _anchor, ...rest }) => rest);

const firstSentence = (text) => /^.*?[.!?](?=\s|$)/s.exec(text.trim())?.[0] ?? text;

function sample(base, { date, storyIndexes, diveConcepts, current }) {
  const stories = storyIndexes.map((index) => {
    const story = base.stories[index];
    const text = `${story.whatHappened}\n${story.whyItMatters}`;
    return { ...story, background: current ? withAnchors(story.background, text) : withoutAnchors(story.background) };
  });
  const diveBackground = base.deepDive.background.slice(...diveConcepts);
  const deepDive = {
    ...base.deepDive,
    background: current ? withAnchors(diveBackground, base.deepDive.body) : withoutAnchors(diveBackground),
  };
  const concepts = [...stories.flatMap((story) => story.background), ...deepDive.background];
  const seen = new Set();
  const glossary = concepts.filter(({ term }) => !seen.has(glossaryKey(term)) && seen.add(glossaryKey(term)));
  const { recall: _recall, ...rest } = base;

  return {
    ...rest,
    date,
    generatedAt: `${date}T06:${String(10 + storyIndexes.length).padStart(2, '0')}:00.000Z`,
    intro: current ? firstSentence(base.intro) : base.intro,
    stories,
    deepDive,
    glossary,
    minutes: { ...base.minutes, briefing: Math.max(1, Math.round((base.minutes.briefing * stories.length) / base.stories.length)) },
    ...(current && {
      recall: glossary.slice(0, 3).map(({ term, explanation }) => ({ question: `What is ${waysToWrite(term)[0].toLowerCase()}?`, answer: explanation })),
    }),
  };
}

const dates = (await readdir(SOURCE_DIR)).filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file)).sort();
const newest = dates.at(-1);
if (!newest) throw new Error('No published edition to make samples from. Write one with "pnpm edition --publish".');
const base = JSON.parse(await readFile(path.join(SOURCE_DIR, newest), 'utf8'));
if (base.stories.length < 7) throw new Error(`${newest} has ${base.stories.length} stories; the samples need seven.`);

const samples = [
  sample(base, { date: base.date, storyIndexes: [0, 1, 2, 3, 4, 5, 6], diveConcepts: [0], current: true }),
  sample(base, { date: daysBefore(base.date, 1), storyIndexes: [2, 5, 3], diveConcepts: [0, 1], current: true }),
  sample(base, { date: daysBefore(base.date, 2), storyIndexes: [4, 6], diveConcepts: [4], current: false }),
];

await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });
for (const edition of samples) {
  await writeFile(path.join(OUT_DIR, `${edition.date}.json`), `${JSON.stringify(edition, null, 2)}\n`);
  const concepts = [...edition.stories.flatMap((story) => story.background), ...edition.deepDive.background];
  const anchored = concepts.filter((concept) => concept.anchor).length;
  console.log(`${edition.date}: ${edition.stories.length} stories, ${concepts.length} concepts (${anchored} with an anchor), ${edition.recall?.length ?? 0} questions`);
}
console.log(`Written to ${path.relative(process.cwd(), OUT_DIR)}. Run the app on them with EDITIONS_DIR=${path.relative(process.cwd(), OUT_DIR).replaceAll('\\', '/')} pnpm dev`);
