import { describe, expect, it } from 'vitest';
import { smartQuotes } from './typography';

describe('smartQuotes', () => {
  it('curls double quotes around a phrase', () => {
    expect(smartQuotes('The lab called it "a real result" today.')).toBe('The lab called it “a real result” today.');
    expect(smartQuotes('"Quoted from the start," she said.')).toBe('“Quoted from the start,” she said.');
    expect(smartQuotes('a so-called ("soft") launch')).toBe('a so-called (“soft”) launch');
  });

  it('curls apostrophes in contractions and possessives', () => {
    expect(smartQuotes("It doesn't change OpenAI's plan.")).toBe('It doesn’t change OpenAI’s plan.');
    expect(smartQuotes("the models' weights")).toBe('the models’ weights');
    expect(smartQuotes("the '90s")).toBe('the ’90s');
  });

  it('curls single quotes, alone and inside double quotes', () => {
    expect(smartQuotes("the 'exotic' case")).toBe('the ‘exotic’ case');
    expect(smartQuotes(`"He said 'no' twice"`)).toBe('“He said ‘no’ twice”');
  });

  it('closes a quote that follows a number', () => {
    expect(smartQuotes('revenue "flat at $50 billion" and "up 12"')).toBe('revenue “flat at $50 billion” and “up 12”');
  });

  it('uses the character before the text when a sentence is converted in pieces', () => {
    expect(smartQuotes('" he said', 'd')).toBe('” he said');
    expect(smartQuotes('"', ' ')).toBe('“');
    expect(smartQuotes("'s plan", 'I')).toBe('’s plan');
  });

  it('leaves text without quotes exactly as it is', () => {
    const text = 'Nothing to change here: 7 stories, 25 minutes.';
    expect(smartQuotes(text)).toBe(text);
    expect(smartQuotes('')).toBe('');
  });
});
