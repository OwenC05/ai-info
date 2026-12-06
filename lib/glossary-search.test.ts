import { describe, expect, it } from 'vitest';
import { prepareSearch, searchGlossary, searchWords, type SearchText } from './glossary-search';

/** A small glossary, A to Z as the page gives it. The id is the term, so the expectations read as terms. */
const entry = (term: string, text: string): SearchText => ({ id: term, term, text });
const GLOSSARY = prepareSearch([
  entry('Ablation', 'An experiment that removes one component of a system to measure how much it contributes.'),
  entry('Cyber range', 'An isolated network of machines used to test attackers. It is like a staging environment.'),
  entry('Held-out data', 'Examples kept back from training so that a model is tested on text it has never seen.'),
  entry('KV cache', 'The saved keys and values of earlier tokens, so that attention is not recomputed. Caches grow with context.'),
  entry('Linear attention', 'A cheaper form of attention whose cost grows in a straight line. It needs no KV cache at all.'),
  entry('Mixture of experts (MoE)', 'A model built from many smaller networks, with a router that sends each token to a few.'),
  entry('Naïve Bayes', 'A classifier that treats every feature as independent. Rényi called it crude.'),
  entry('Post-quantum cryptography (PQC)', 'Encryption designed to survive quantum computers.'),
  entry('Pretraining loss', 'The number a model is trained to push down while it learns to predict the next token.'),
  entry('Reinforcement learning (RL) post-training', 'A second phase in which a model is rewarded for behaviour.'),
  entry('Reward hacking', 'When a model finds a loophole that earns the reward without doing the task. Early examples were games.'),
]);

const find = (query: string) => searchGlossary(GLOSSARY, query);
const terms = (query: string) => find(query)?.inTerm;
const mentions = (query: string) => find(query)?.inText;
const named = (query: string) => find(query)?.exact;
const NOTHING = { inTerm: [], exact: [], inText: [] };

describe('the words the search compares', () => {
  it('ignores case, accents, hyphens, brackets and apostrophes', () => {
    expect(searchWords('Mixture-of-experts (MoE)')).toEqual(['mixture', 'of', 'experts', 'moe']);
    expect(searchWords('Naïve Bayes')).toEqual(['naive', 'bayes']);
    expect(searchWords('  Rényi’s   entropy… ')).toEqual(['renyis', 'entropy']);
    expect(searchWords("the model's weights")).toEqual(['the', 'models', 'weights']);
    expect(searchWords('GPT-4o / o3')).toEqual(['gpt', '4o', 'o3']);
  });

  it('finds no words in nothing, spaces or punctuation', () => {
    expect(searchWords('')).toEqual([]);
    expect(searchWords('   ')).toEqual([]);
    expect(searchWords(' - (…) ')).toEqual([]);
  });
});

describe('searching the glossary', () => {
  it('finds a term by the letters it starts with, whatever the case', () => {
    expect(terms('kv')).toEqual(['KV cache']);
    expect(terms('KV')).toEqual(['KV cache']);
    expect(terms('abl')).toEqual(['Ablation']);
    expect(terms('Kv CaChE')).toEqual(['KV cache']);
  });

  it('finds the abbreviation in brackets', () => {
    expect(terms('MoE')).toEqual(['Mixture of experts (MoE)']);
    expect(terms('pqc')).toEqual(['Post-quantum cryptography (PQC)']);
    expect(terms('rl')).toEqual(['Reinforcement learning (RL) post-training']);
  });

  it('treats a hyphen and a space as the same', () => {
    expect(terms('mixture-of-experts')).toEqual(['Mixture of experts (MoE)']);
    expect(terms('mixture of experts')).toEqual(['Mixture of experts (MoE)']);
    expect(terms('post quantum')).toEqual(['Post-quantum cryptography (PQC)']);
    expect(terms('held out')).toEqual(['Held-out data']);
    expect(terms('post-training')).toEqual(['Reinforcement learning (RL) post-training']);
  });

  it('finds a term written closed up, hyphenated or spaced, whichever way the glossary has it', () => {
    expect(terms('kvcache')).toEqual(['KV cache']);
    expect(terms('kv-cache')).toEqual(['KV cache']);
    expect(terms('pre-training')).toEqual(['Pretraining loss']);
    expect(terms('pre training loss')).toEqual(['Pretraining loss']);
    expect(terms('postquantum')).toEqual(['Post-quantum cryptography (PQC)']);
  });

  it('ignores accents in what is typed and in the glossary', () => {
    expect(terms('naive')).toEqual(['Naïve Bayes']);
    expect(terms('NAÏVE')).toEqual(['Naïve Bayes']);
    expect(mentions('renyi')).toEqual(['Naïve Bayes']);
    expect(terms('ablatión')).toEqual(['Ablation']);
  });

  it('finds words in the explanation, and lists them after matches on the term', () => {
    expect(find('kv')).toEqual({ inTerm: ['KV cache'], exact: [], inText: ['Linear attention'] });
    expect(find('staging')).toEqual({ inTerm: [], exact: [], inText: ['Cyber range'] });
    expect(find('attention')).toEqual({ inTerm: ['Linear attention'], exact: [], inText: ['KV cache'] });
  });

  it('puts a term that begins with the search before one that has it in a later word, then one that has it inside a word', () => {
    expect(terms('re')).toEqual(['Reinforcement learning (RL) post-training', 'Reward hacking']);
    expect(terms('training')).toEqual(['Reinforcement learning (RL) post-training', 'Pretraining loss']);
    expect(terms('cache')).toEqual(['KV cache']);
    expect(terms('post')).toEqual(['Post-quantum cryptography (PQC)', 'Reinforcement learning (RL) post-training']);
  });

  it('says which entries the search names outright: the whole term, the term without its brackets, or the abbreviation', () => {
    expect(named('kv cache')).toEqual(['KV cache']);
    expect(named('KV-Cache')).toEqual(['KV cache']);
    expect(named('kvcache')).toEqual(['KV cache']);
    expect(named('mixture of experts')).toEqual(['Mixture of experts (MoE)']);
    expect(named('mixture-of-experts (moe)')).toEqual(['Mixture of experts (MoE)']);
    expect(named('MoE')).toEqual(['Mixture of experts (MoE)']);
    expect(named('reinforcement learning post-training')).toEqual(['Reinforcement learning (RL) post-training']);
    expect(named('naive bayes')).toEqual(['Naïve Bayes']);
    // The start of a term is not its name.
    expect(named('kv')).toEqual([]);
    expect(named('mixture of')).toEqual([]);
    expect(named('cache')).toEqual([]);
  });

  it('lists an entry the search names before one that only begins with it', () => {
    const glossary = prepareSearch([entry('Attention head', 'One of several.'), entry('RLHF', 'Feedback.'), entry('Self-attention (RL)', 'A layer.'), entry('Attention', 'Weights.')]);
    expect(searchGlossary(glossary, 'attention')).toEqual({ inTerm: ['Attention', 'Attention head', 'Self-attention (RL)'], exact: ['Attention'], inText: [] });
    expect(searchGlossary(glossary, 'rl')).toEqual({ inTerm: ['Self-attention (RL)', 'RLHF'], exact: ['Self-attention (RL)'], inText: [] });
  });

  it('keeps A to Z order among matches that are equally good', () => {
    expect(mentions('model')).toEqual([
      'Held-out data',
      'Mixture of experts (MoE)',
      'Pretraining loss',
      'Reinforcement learning (RL) post-training',
      'Reward hacking',
    ]);
  });

  it('needs every word typed, in the term or in the explanation', () => {
    expect(find('kv tokens')).toEqual({ inTerm: [], exact: [], inText: ['KV cache'] });
    expect(find('experts mixture')).toEqual({ inTerm: ['Mixture of experts (MoE)'], exact: [], inText: [] });
    expect(find('kv router')).toEqual(NOTHING);
  });

  it('matches the start of a word in an explanation, not the middle of one', () => {
    // "rl" is inside "early" in the explanation of reward hacking.
    expect(find('rl')).toEqual({ inTerm: ['Reinforcement learning (RL) post-training'], exact: ['Reinforcement learning (RL) post-training'], inText: [] });
    expect(mentions('tok')).toEqual(['KV cache', 'Mixture of experts (MoE)', 'Pretraining loss']);
  });

  it('matches inside a word of a term only from 3 letters, and never across two words', () => {
    expect(terms('rai')).toEqual(['Pretraining loss', 'Reinforcement learning (RL) post-training']);
    expect(terms('ra')).toEqual(['Cyber range']);
    // "ture of" closed up is inside "mixtureofexperts", and "rlp" would join "(RL)" to "post": neither is something a reader meant.
    expect(find('tureof')).toEqual(NOTHING);
    expect(find('yberr')).toEqual(NOTHING);
  });

  it('finds the singular when a plural is typed', () => {
    expect(terms('caches')).toEqual(['KV cache']);
    expect(terms('experts')).toEqual(['Mixture of experts (MoE)']);
    expect(terms('ablations')).toEqual(['Ablation']);
    // "los" is not a word, so "loss" does not turn into a search for it.
    expect(terms('loss')).toEqual(['Pretraining loss']);
  });

  it('tells nothing typed apart from nothing found', () => {
    expect(find('')).toBeNull();
    expect(find('   ')).toBeNull();
    expect(find('-')).toBeNull();
    expect(find('flibbertigibbet')).toEqual(NOTHING);
  });

  it('searches an empty glossary without complaint', () => {
    expect(searchGlossary([], 'kv')).toEqual(NOTHING);
    expect(prepareSearch([])).toEqual([]);
  });
});

describe('searching a glossary of several hundred entries', () => {
  const SYLLABLES = ['ten', 'sor', 'grad', 'ient', 'lay', 'er', 'norm', 'drop', 'out', 'batch', 'loss', 'rate', 'head', 'mask', 'seq', 'log'];
  const word = (seed: number) => `${SYLLABLES[seed % 16]}${SYLLABLES[(seed >> 4) % 16]}${SYLLABLES[(seed >> 8) % 16]}`;
  const many = Array.from({ length: 600 }, (_, n): SearchText => {
    const explanation = Array.from({ length: 55 }, (_, position) => word(n * 131 + position * 17)).join(' ');
    return { id: `term-${n}`, term: `${word(n * 7 + 3)} ${word(n * 13 + 5)} (T${n})`, text: `${explanation}.` };
  });
  const index = prepareSearch([...many, { id: 'term-kv-cache', term: 'KV cache', text: 'The saved keys and values of earlier tokens.' }]);

  it('finds the one entry that matches among them', () => {
    expect(searchGlossary(index, 'kv')).toEqual({ inTerm: ['term-kv-cache'], exact: [], inText: [] });
    expect(searchGlossary(index, 'T417')).toEqual({ inTerm: ['term-417'], exact: ['term-417'], inText: [] });
    expect(searchGlossary(index, 'saved keys')).toEqual({ inTerm: [], exact: [], inText: ['term-kv-cache'] });
  });

  it('lists every entry once at most, term matches first and in the order given', () => {
    const found = searchGlossary(index, 'ten')!;
    const all = [...found.inTerm, ...found.inText];
    expect(found.inTerm.length).toBeGreaterThan(10);
    expect(found.inText.length).toBeGreaterThan(100);
    expect(new Set(all).size).toBe(all.length);
    const position = (id: string) => index.findIndex((each) => each.id === id);
    const inOrder = (ids: string[]) => ids.every((id, at) => at === 0 || position(ids[at - 1]!) < position(id));
    expect(inOrder(found.inText)).toBe(true);
  });

  it('answers quickly enough to run on every keystroke', () => {
    const queries = ['t', 'te', 'ten', 'tens', 'tensor', 'grad-ient', 'kv', 'loss rate', 'nothing here', 'T59'];
    const started = performance.now();
    for (let round = 0; round < 10; round += 1) for (const query of queries) searchGlossary(index, query);
    const each = (performance.now() - started) / (10 * queries.length);
    // A frame is 16 ms. This allows for a slow test machine: measured, a search of these 601 entries takes about 1.3 ms.
    expect(each).toBeLessThan(16);
  });
});
