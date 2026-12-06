import { describe, expect, it } from 'vitest';
import { earlierEditionName, explainedWhere, recallQuestions } from './recall';

type Asked = Parameters<typeof recallQuestions>[0];

const concept = (term: string, explanation = `About ${term}.`) => ({ term, explanation });
const edition = (
  stories: ReturnType<typeof concept>[][],
  deepDive: ReturnType<typeof concept>[] = [],
  recall?: { question: string; answer: string }[],
): Asked => ({ date: '2026-12-03', stories: stories.map((background) => ({ background })), deepDive: { background: deepDive }, recall }) as unknown as Asked;

describe('questions about the previous edition', () => {
  it('asks the questions written for the edition when it has them', () => {
    const recall = [
      { question: 'Why does loss alone say little about progress?', answer: 'It is measured before post-training.' },
      { question: 'What did the NSA ask for?', answer: 'A move to post-quantum algorithms now.' },
    ];
    expect(recallQuestions(edition([[concept('KV cache')]], [], recall))).toEqual(recall);
  });

  it('asks at most 4 written questions and drops any that are incomplete', () => {
    const prompt = (n: number) => ({ question: `Question ${n}?`, answer: `Answer ${n}.` });
    const recall = [prompt(1), { question: ' ', answer: 'No question.' }, prompt(2), prompt(3), prompt(4), prompt(5)];
    expect(recallQuestions(edition([], [], recall)).map((each) => each.question)).toEqual(['Question 1?', 'Question 2?', 'Question 3?', 'Question 4?']);
  });

  it('makes questions from the concepts explained when the edition has none of its own', () => {
    const questions = recallQuestions(edition([[concept('Annualised revenue (run rate)', 'A year of revenue at the current rate.')]], [concept('Linear attention')]));
    expect(questions).toEqual([
      {
        question: 'What is Annualised revenue (run rate)?',
        answer: 'A year of revenue at the current rate.',
        explained: { href: '/e/2026-12-03#term-annualised-revenue', story: 1 },
      },
      {
        question: 'What is Linear attention?',
        answer: 'About Linear attention.',
        explained: { href: '/e/2026-12-03/deep-dive#term-linear-attention', story: null },
      },
    ]);
  });

  it('falls back to concepts when the written questions are all unusable', () => {
    const questions = recallQuestions(edition([[concept('KV cache')]], [], [{ question: '', answer: '' }]));
    expect(questions.map((each) => each.question)).toEqual(['What is KV cache?']);
  });

  it('asks about 3 concepts at most: one from the deep dive, the rest one per story, in reading order', () => {
    const early = edition(
      [[concept('Annualised revenue (run rate)')], [concept('Mixture of experts (MoE)'), concept('KV cache')]],
      [concept('Linear attention'), concept('Log-gap scoring')],
    );
    expect(recallQuestions(early).map((each) => each.question)).toEqual([
      'What is Annualised revenue (run rate)?',
      'What is Mixture of experts (MoE)?',
      'What is Linear attention?',
    ]);

    // Seven stories: the first two stories and the deep dive, not three concepts from story 1.
    const full = edition(
      [[concept('A1'), concept('A2'), concept('A3')], [concept('B1')], [concept('C1')]],
      [concept('D1')],
    );
    expect(recallQuestions(full).map((each) => each.question)).toEqual(['What is A1?', 'What is B1?', 'What is D1?']);
  });

  it('takes more from one place when the others have nothing to ask about', () => {
    const storiesOnly = edition([[concept('A1'), concept('A2')], [], [concept('C1'), concept('C2')]]);
    expect(recallQuestions(storiesOnly).map((each) => each.question)).toEqual(['What is A1?', 'What is A2?', 'What is C1?']);
    const diveOnly = edition([[]], [concept('D1'), concept('D2'), concept('D3'), concept('D4')]);
    expect(recallQuestions(diveOnly).map((each) => each.question)).toEqual(['What is D1?', 'What is D2?', 'What is D3?']);
  });

  it('asks about a concept once when a story and the deep dive both explain it', () => {
    const repeated = edition([[concept('Mixture of experts (MoE)')]], [concept('Mixture-of-experts'), concept('Ablation')]);
    expect(recallQuestions(repeated)).toEqual([
      expect.objectContaining({ question: 'What is Mixture of experts (MoE)?', explained: { href: '/e/2026-12-03#term-mixture-of-expert', story: 1 } }),
      expect.objectContaining({ question: 'What is Ablation?', explained: { href: '/e/2026-12-03/deep-dive#term-ablation', story: null } }),
    ]);
  });

  it('has nothing to ask when the edition explained nothing', () => {
    expect(recallQuestions(edition([[], []]))).toEqual([]);
  });
});

describe('the name of an earlier edition', () => {
  it('uses the weekday while that can only mean one day', () => {
    expect(earlierEditionName('2026-12-04', '2026-12-05')).toBe("Friday's edition");
    expect(earlierEditionName('2026-11-29', '2026-12-05')).toBe("Sunday's edition");
  });

  it('uses the date once the edition is a week old or more', () => {
    expect(earlierEditionName('2026-11-28', '2026-12-05')).toBe('the edition of 28 November');
    expect(earlierEditionName('2026-10-01', '2026-12-05')).toBe('the edition of 1 October');
  });

  it('says where an answer was explained, naming the day so it is not taken for today', () => {
    expect(explainedWhere(2, '2026-12-03', '2026-12-04')).toBe("Explained in Thursday's story 2");
    expect(explainedWhere(null, '2026-12-03', '2026-12-04')).toBe("Explained in Thursday's deep dive");
    expect(explainedWhere(2, '2026-11-20', '2026-12-04')).toBe('Explained in story 2 of 20 November');
    expect(explainedWhere(null, '2026-11-20', '2026-12-04')).toBe('Explained in the deep dive of 20 November');
  });
});
