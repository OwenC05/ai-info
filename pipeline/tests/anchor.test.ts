import { describe, expect, it } from 'vitest';
import { ANCHOR_MAX_CHARACTERS, ANCHOR_MAX_WORDS, anchorConcepts, findAnchor, markableText } from '../lib/anchor';
import type { Concept } from '../lib/glossary';

const concept = (term: string, anchor?: string): Concept => ({ term, explanation: 'An explanation.', anchor });

const WHAT_HAPPENED = 'Chinese lab MiniMax released M4, a text-and-image mixture-of-experts model. To save memory it moves much of the KV cache to SSDs.';
const WHY_IT_MATTERS = 'Strong results on domestic chips weaken the case for export controls.';

describe('findAnchor', () => {
  it('keeps an anchor that is in the text exactly as the writer gave it', () => {
    expect(findAnchor(concept('Mixture of experts (MoE)', 'mixture-of-experts'), [WHAT_HAPPENED, WHY_IT_MATTERS])).toBe('mixture-of-experts');
    expect(findAnchor(concept('KV cache', 'KV cache'), [WHAT_HAPPENED, WHY_IT_MATTERS])).toBe('KV cache');
    // The anchor need not be the term: it is whatever words the writer pointed at.
    expect(findAnchor(concept('Export controls', 'the case for export controls'), [WHAT_HAPPENED, WHY_IT_MATTERS])).toBe('the case for export controls');
    expect(findAnchor(concept('KV cache', '  KV cache '), [WHAT_HAPPENED])).toBe('KV cache');
  });

  it('accepts an anchor from either text of a story, and prefers the first text when both name the term', () => {
    expect(findAnchor(concept('Export controls', 'export controls'), [WHAT_HAPPENED, WHY_IT_MATTERS])).toBe('export controls');
    expect(findAnchor(concept('Export controls', 'Export Controls'), ['Export controls tightened.', 'Why export controls matter.'])).toBe('Export controls');
  });

  it('falls back to the term when the anchor is not in the text', () => {
    // The writer returned the glossary spelling instead of copying the sentence.
    expect(findAnchor(concept('Mixture of experts (MoE)', 'Mixture of experts'), [WHAT_HAPPENED])).toBe('mixture-of-experts');
    expect(findAnchor(concept('Mixture of experts (MoE)', 'a sparse routing architecture'), [WHAT_HAPPENED])).toBe('mixture-of-experts');
    expect(findAnchor(concept('KV cache', ''), [WHAT_HAPPENED])).toBe('KV cache');
    expect(findAnchor(concept('KV cache'), [WHAT_HAPPENED])).toBe('KV cache');
  });

  it('finds a term with its bracketed part, without it, or by the bracketed part alone', () => {
    const term = 'Post-quantum cryptography (PQC)';
    expect(findAnchor(concept(term), ['An advisory urged a move to post-quantum cryptography (PQC).'])).toBe('post-quantum cryptography (PQC)');
    expect(findAnchor(concept(term), ['An advisory urged a move to post-quantum cryptography.'])).toBe('post-quantum cryptography');
    expect(findAnchor(concept(term), ['The labs are pulling forward their PQC migrations.'])).toBe('PQC');
    // A bracket in the middle of a term, and a bracket that holds another name and not an abbreviation.
    expect(findAnchor(concept('Reinforcement learning (RL) post-training'), ['Loss misses RL gains.'])).toBe('RL');
    expect(findAnchor(concept('Reinforcement learning (RL) post-training'), ['Most gains now come from reinforcement learning post-training.'])).toBe(
      'reinforcement learning post-training',
    );
    expect(findAnchor(concept('Annualised revenue (run rate)'), ['Its run rate was flat.'])).toBe('run rate');
  });

  it('anchors the first use, whichever form of the term that is', () => {
    const text = 'RL gains do not show in loss. Reinforcement learning (RL) is a later stage.';
    expect(findAnchor(concept('Reinforcement learning (RL)'), [text])).toBe('RL');
    expect(findAnchor(concept('Reinforcement learning (RL)'), ['Reinforcement learning (RL) is a later stage. RL gains do not show in loss.'])).toBe(
      'Reinforcement learning (RL)',
    );
  });

  it('ignores case and treats hyphens and spaces as the same', () => {
    expect(findAnchor(concept('Mixture of experts'), ['Mixture-of-experts models route each token.'])).toBe('Mixture-of-experts');
    expect(findAnchor(concept('Mixture-of-experts'), ['A mixture of experts routes each token.'])).toBe('mixture of experts');
    expect(findAnchor(concept('Mixture of experts'), ['A mixture‑of‑experts model.'])).toBe('mixture‑of‑experts');
    expect(findAnchor(concept('Held-out data'), ['Scores are measured on held out data.'])).toBe('held out data');
    expect(findAnchor(concept('Pretraining loss', 'pretraining Loss'), ['Anthropic published its pretraining loss curve.'])).toBe('pretraining loss');
    // A term does not run across a line break: the app shows each paragraph on its own.
    expect(findAnchor(concept('Mixture of experts'), ['It is a mixture\n\nof experts.'])).toBeUndefined();
  });

  it('matches whole words, in the singular or the plural', () => {
    expect(findAnchor(concept('Material weakness'), ['Nvidia disclosed material weaknesses in its controls.'])).toBe('material weaknesses');
    expect(findAnchor(concept('Sparse autoencoders'), ['A sparse autoencoder finds the features.'])).toBe('sparse autoencoder');
    expect(findAnchor(concept('Ablation', 'ablation'), ['Two ablations showed why.'])).toBe('ablations');
    expect(findAnchor(concept('Reinforcement learning (RL)'), ['The URL was wrong.'])).toBeUndefined();
    expect(findAnchor(concept('Loss', 'loss'), ['The format is lossless.'])).toBeUndefined();
    expect(findAnchor(concept('Loss'), ['A lab in Los Angeles.'])).toBeUndefined();
  });

  it('does not take an ordinary word for an abbreviation', () => {
    expect(findAnchor(concept('Importance sampling (IS)'), ['This is the first public case.'])).toBeUndefined();
    expect(findAnchor(concept('Retrieval-augmented generation (RAG)'), ['A rag of loosely joined ideas.'])).toBeUndefined();
    expect(findAnchor(concept('Retrieval-augmented generation (RAG)'), ['Most RAG pipelines rerank.'])).toBe('RAG');
    expect(findAnchor(concept('KV cache'), ['The kv cache is on disk.'])).toBeUndefined();
  });

  it('gives no anchor when the text never names the concept', () => {
    const text = 'Bruce Schneier reads the list as pointing to 256-bit elliptic curves: P-256 and Curve25519.';
    expect(findAnchor(concept('Elliptic curve cryptography (ECC)', 'elliptic curve cryptography'), [text])).toBeUndefined();
    expect(findAnchor(concept('Cyber range', 'Cyber range'), ['Unlike earlier test ranges, it had no planted attack path.'])).toBeUndefined();
    expect(findAnchor(concept('Cyber range'), [''])).toBeUndefined();
  });

  it('does not anchor inside a heading, a link or a code span', () => {
    const body = [
      '## Linear attention in practice',
      'See [the linear attention survey](https://example.com/linear-attention) or run `linear attention` yourself.',
      'In short, linear attention keeps a fixed-size running state.',
    ].join('\n\n');
    // The words appear four times; only the last is running text the app can mark.
    expect(findAnchor(concept('Linear attention', 'linear attention'), [body])).toBe('linear attention');
    expect(findAnchor(concept('Linear attention', 'Linear attention'), [body])).toBe('linear attention');

    expect(findAnchor(concept('Linear attention', 'Linear attention'), ['## Linear attention in practice\n\nIt keeps a running state.'])).toBeUndefined();
    expect(findAnchor(concept('Linear attention', 'linear attention'), ['See [the linear attention survey](https://example.com/a_(b)).'])).toBeUndefined();
    expect(findAnchor(concept('Linear attention', 'linear attention'), ['See [the linear attention survey][1].'])).toBeUndefined();
    expect(findAnchor(concept('top_p', 'top_p'), ['Set `top_p` to 0.9.'])).toBeUndefined();
    expect(findAnchor(concept('Linear attention', 'linear attention'), ['```python\n# linear attention\n```\n\nNothing else.'])).toBeUndefined();
    expect(findAnchor(concept('Attention'), ['Read https://example.com/attention for more.'])).toBeUndefined();
  });

  it('sets aside an anchor that is a sentence and not a term, even though the text has it', () => {
    const sentence = 'Chinese lab MiniMax released M4, a text-and-image mixture-of-experts model.';
    expect(WHAT_HAPPENED).toContain(sentence);
    // The term is in the text, so the anchor becomes its first use.
    expect(findAnchor(concept('Mixture of experts (MoE)', sentence), [WHAT_HAPPENED, WHY_IT_MATTERS])).toBe('mixture-of-experts');
    expect(findAnchor(concept('KV cache', `**${sentence}**`), [WHAT_HAPPENED])).toBe('KV cache');
    // The term is not in the text, so there is nothing to mark and the anchor is left out.
    const range = 'Unlike earlier test ranges, it had no deliberately planted attack path.';
    expect(findAnchor(concept('Cyber range', range), [`${range} The models found their own way in.`])).toBeUndefined();
    expect(anchorConcepts([{ term: 'Cyber range', explanation: 'A test network.', anchor: range }], [range])).toEqual([
      { term: 'Cyber range', explanation: 'A test network.' },
    ]);
  });

  it('keeps an anchor of up to six words and sixty characters, and no longer', () => {
    const text = 'To save memory it moves much of the KV cache to SSDs.';
    expect(findAnchor(concept('KV cache', 'moves much of the KV cache'), [text])).toBe('moves much of the KV cache');
    expect(findAnchor(concept('KV cache', 'it moves much of the KV cache'), [text])).toBe('KV cache');

    const sixty = 'counterfactual regret minimisation with learned abstractions';
    const sixtyOne = 'counterfactual regret minimisation using learned abstractions';
    expect([sixty.length, sixtyOne.length]).toEqual([ANCHOR_MAX_CHARACTERS, ANCHOR_MAX_CHARACTERS + 1]);
    expect([sixty, sixtyOne].map((phrase) => phrase.split(' ').length)).toEqual([ANCHOR_MAX_WORDS, ANCHOR_MAX_WORDS]);
    expect(findAnchor(concept('Regret minimisation', sixty), [`Poker programs use ${sixty} to plan.`])).toBe(sixty);
    expect(findAnchor(concept('Regret minimisation', sixtyOne), [`Poker programs use ${sixtyOne} to plan.`])).toBe('regret minimisation');
    expect(findAnchor(concept('Nash equilibrium', sixtyOne), [`Poker programs use ${sixtyOne} to plan.`])).toBeUndefined();
    // The limit is on what the writer returned. A long glossary term found in the text is still the term.
    const longTerm = 'Reinforcement learning from human feedback with constitutional classifiers';
    expect(findAnchor(concept(longTerm), [`The lab uses ${longTerm.toLowerCase()} here.`])).toBe(longTerm.toLowerCase());
  });

  it('copes with terms that contain punctuation', () => {
    expect(findAnchor(concept('C++'), ['The runtime is written in C++ today.'])).toBe('C++');
    expect(findAnchor(concept('A* search'), ['The planner uses A* search to find a route.'])).toBe('A* search');
    expect(findAnchor(concept('p(doom)'), ['Their p(doom) estimates differ.'])).toBe('p(doom)');
    expect(findAnchor(concept('[CLS] token'), ['The [CLS] token summarises the input.'])).toBe('[CLS] token');
    expect(findAnchor(concept("Goodhart's law"), ['Goodhart’s Law says a measure that becomes a target stops measuring.'])).toBe('Goodhart’s Law');
    expect(findAnchor(concept('Top-k / top-p sampling'), ['It uses top-k / top-p sampling.'])).toBe('top-k / top-p sampling');
    for (const term of ['\\boxed{x}', 'a|b', 'x^2 loss', '$ per token', '(', '()', 'Q (', '?', '']) {
      expect(findAnchor(concept(term, term), ['Plain text with none of that in it.'])).toBeUndefined();
    }
  });

  it('finds a term the writer set in bold or italics, without the emphasis marks', () => {
    expect(findAnchor(concept('Reward hacking', '**Reward hacking**'), ['**Reward hacking** is maximising the score.'])).toBe('Reward hacking');
    expect(findAnchor(concept('Reward hacking'), ['This is *reward hacking*: maximising the score.'])).toBe('reward hacking');
  });
});

describe('markableText', () => {
  it('blanks what the app cannot mark and keeps every other character in place', () => {
    const body = '## Heading\n\nText with `code` and [a link](https://example.com).\n\n```\nfenced\n```\n\nMore text.';
    const markable = markableText(body);
    expect(markable).toHaveLength(body.length);
    expect(markable.replaceAll('\u0000', '')).toBe('\n\nText with  and .\n\n\n\n\n\nMore text.');
    expect(markable.indexOf('More text.')).toBe(body.indexOf('More text.'));
  });
});

describe('anchorConcepts', () => {
  it('sets the anchor it found and leaves the field out when there is none', () => {
    const concepts = anchorConcepts(
      [
        { term: 'Mixture of experts (MoE)', explanation: 'First.', anchor: 'Mixture of experts' },
        { term: 'Elliptic curve cryptography (ECC)', explanation: 'Second.', anchor: 'ECC' },
      ],
      [WHAT_HAPPENED, WHY_IT_MATTERS],
    );
    expect(concepts).toEqual([
      { term: 'Mixture of experts (MoE)', explanation: 'First.', anchor: 'mixture-of-experts' },
      { term: 'Elliptic curve cryptography (ECC)', explanation: 'Second.' },
    ]);
    expect(Object.keys(concepts[1] ?? {})).toEqual(['term', 'explanation']);
  });
});
