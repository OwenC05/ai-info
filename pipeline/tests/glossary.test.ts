import { describe, expect, it } from 'vitest';
import { glossaryKey, mergeConcepts } from '../lib/glossary';

/** The key as it was before spellings were folded. A term with no word that has two spellings must still get it. */
const keyBefore = (term: string): string =>
  term
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s$/, '');

describe('glossaryKey', () => {
  it('is the same however the brackets, hyphens, capitals and plural of a term are written', () => {
    expect(glossaryKey('Mixture of experts (MoE)')).toBe('mixture of expert');
    expect(glossaryKey('Mixture-of-experts')).toBe('mixture of expert');
    expect(glossaryKey('KV cache')).toBe('kv cache');
    expect(glossaryKey('Reward hacking')).toBe('reward hacking');
  });

  it('is the same for the British and the American spelling of a term', () => {
    const pairs: [british: string, american: string][] = [
      // -ise and -ize, with their endings.
      ['Annualised revenue (run rate)', 'Annualized revenue (run rate)'],
      ['Tokenisation', 'Tokenization'],
      ['Tokeniser', 'Tokenizers'],
      ['Byte-pair tokenising', 'Byte pair tokenizing'],
      ['Quantisation-aware training', 'Quantization-aware training'],
      ['Optimiser state', 'Optimizer state'],
      ['Regularise', 'Regularize'],
      ['Synthesised data', 'Synthesized data'],
      ['Organisational risk', 'Organizational risk'],
      ['Linearisability', 'Linearizability'],
      // -yse and -yze.
      ['Analyse', 'Analyze'],
      ['Static analyser', 'Static analyzer'],
      ['Catalysed reaction', 'Catalyzed reaction'],
      // -our and -or.
      ['Emergent behaviour', 'Emergent behavior'],
      ['Behavioural cloning', 'Behavioral cloning'],
      ['Model misbehaviour', 'Model misbehavior'],
      ['k-nearest neighbours (kNN)', 'K-nearest neighbors'],
      ['Colour space', 'Color space'],
      ['Safe harbour', 'Safe harbor'],
      ['Labour market', 'Labor market'],
      // A doubled l before an ending.
      ['Language modelling', 'Language modeling'],
      ['Data labelling', 'Data labeling'],
      ['Mislabelled example', 'Mislabeled example'],
      ['Signalling', 'Signaling'],
      // Single words.
      ['Data centre', 'Data centers'],
      ['Human-centred design', 'Human-centered design'],
      ['Defence in depth', 'Defense in depth'],
      ['Open-source licence', 'Open-source license'],
      ['Bug bounty programme', 'Bug bounty program'],
      ['Analogue chip', 'Analog chips'],
      ['Training artefact', 'Training artifact'],
      ['Grey-box testing', 'Gray-box testing'],
      // Two such words in one term.
      ['Behavioural tokenisation', 'Behavioral tokenization'],
    ];
    for (const [british, american] of pairs) expect(glossaryKey(american), american).toBe(glossaryKey(british));

    // The 5 December edition explained the first of these and the 6 December edition the second.
    expect(glossaryKey('Annualised revenue (run rate)')).toBe('annualised revenue');
    expect(glossaryKey('Annualized revenue (run rate)')).toBe('annualised revenue');
  });

  it('leaves a term alone when none of its words has two spellings', () => {
    const terms = [
      // Every term the 5 December edition explained, bar the one above.
      'Post-quantum cryptography (PQC)',
      'Elliptic curve cryptography (ECC)',
      'Pretraining loss',
      'Reinforcement learning (RL) post-training',
      'Exotic smooth structure',
      'Cyber range',
      'Material weakness',
      'Mixture of experts (MoE)',
      'KV cache',
      'Reward hacking',
      'Held-out data',
      'Ablation',
      'Linear attention',
      'Log-gap scoring',
      // Words that end like "tokenise" and "tokenize" and have one spelling.
      'Noise schedule',
      'Denoising diffusion',
      'Supervised learning',
      'Unsupervised pretraining',
      'Enterprise licensing',
      'Precise',
      'Compromised host',
      'Batch size',
      'Image resizing',
      'Oversized context',
      'Downsizing',
      'Prize',
      'Asset seizure',
      'Seized',
      'Event horizon',
      'Citizen developer',
      'Pfizer',
      'Analysis of variance',
      // Words with "our" or "or" in them and one spelling.
      'Four-bit weights',
      'GPU hour',
      'Contour integral',
      'Fourier transform',
      'Open source',
      'Vector database',
      'Tensor',
      'Factor graph',
      'Collaborative filtering',
      'Laboratory',
      'Colorado',
      // Words with a doubled l and one spelling.
      'Polling',
      'Rolling window',
      'Function calling',
      'Controlled experiment',
      'Distillation',
      'Model cancellation',
      // Words near the single words in the list.
      'Programmed',
      'Greyhound',
      'Concentrated',
    ];
    for (const term of terms) expect(glossaryKey(term), term).toBe(keyBefore(term));
  });

  it('keeps different terms apart', () => {
    const pairs: [string, string][] = [
      ['Prize', 'Prise'],
      ['Four', 'For'],
      ['Polling', 'Poling'],
      ['Filling', 'Filing'],
      ['Metre', 'Meter'],
      ['Tokenisation', 'Tokeniser'],
      ['Behaviour', 'Behavioural'],
      ['Analysis', 'Analyser'],
    ];
    for (const [one, other] of pairs) expect(glossaryKey(one), `${one} and ${other}`).not.toBe(glossaryKey(other));
  });
});

describe('mergeConcepts', () => {
  it('keeps the first explanation of a concept, whichever way each one spells it', () => {
    const merged = mergeConcepts([
      { term: 'Annualised revenue (run rate)', explanation: 'British, first.' },
      { term: 'KV cache', explanation: 'Stored keys and values.' },
      { term: 'Annualized revenue (run rate)', explanation: 'American, second.' },
      { term: 'Tokenization', explanation: 'American, first.' },
      { term: 'Tokenisation', explanation: 'British, second.' },
      { term: 'Emergent behaviors', explanation: 'American and plural, first.' },
      { term: 'Emergent behaviour', explanation: 'British, second.' },
      { term: 'Tokeniser', explanation: 'A different concept from tokenisation.' },
    ]);
    expect(merged).toEqual([
      { term: 'Annualised revenue (run rate)', explanation: 'British, first.' },
      { term: 'KV cache', explanation: 'Stored keys and values.' },
      { term: 'Tokenization', explanation: 'American, first.' },
      { term: 'Emergent behaviors', explanation: 'American and plural, first.' },
      { term: 'Tokeniser', explanation: 'A different concept from tokenisation.' },
    ]);
  });
});
