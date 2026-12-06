import { describe, expect, it } from 'vitest';
import { MAX_MERGE_CHARS, branchLink, composeMerge } from './merge';

const m = (id: string, role: 'user' | 'assistant', text: string, extra = {}) => ({ id, role, text, ...extra });
const LINK = branchLink('extid', 'b1');

describe('composeMerge', () => {
  const all = [m('1', 'user', 'What is DSA?'), m('2', 'assistant', 'DSA means **Data Structures and Algorithms**.', { md: 'DSA means **Data Structures and Algorithms**.' })];

  it('starts with the branch link, keeps the question wording and carries the answer (ChatGPT cannot open the link)', () => {
    const r = composeMerge({ name: 'DSA' }, all, all, LINK);
    expect(r.text.startsWith('chrome-extension://extid/sidepanel.html#branch=b1\n')).toBe(true);
    expect(r.text).toContain('Reproduce the response to the following question as closely as possible');
    expect(r.text).toContain('Original question:\nWhat is DSA?');
    expect(r.text).toContain('Original answer (from BranchOff branch “DSA”):\nDSA means **Data Structures and Algorithms**.');
    expect(r.text).toContain('You cannot open the link above');
    expect(r).toMatchObject({ exchanges: 1, omitted: 0 });
  });

  it('empty selection produces nothing to send', () => {
    expect(composeMerge({ name: 'x' }, all, [], LINK)).toEqual({ text: '', exchanges: 0, omitted: 0 });
    expect(composeMerge({ name: 'x' }, [], [], LINK).exchanges).toBe(0);
  });

  it('several questions are numbered and kept in order', () => {
    const more = [...all, m('3', 'user', 'And a stack?'), m('4', 'assistant', 'LIFO.')];
    const t = composeMerge({ name: 'B' }, more, more, LINK).text;
    expect(t).toContain('each of the following questions');
    expect(t.indexOf('Original question 1:')).toBeLessThan(t.indexOf('Original question 2:'));
    expect(t).toContain('Original answer 2 (from BranchOff branch “B”):\nLIFO.');
  });

  it('an answer picked alone brings its question; earlier messages come along as context', () => {
    const more = [m('0', 'user', 'Use Java.'), m('0b', 'assistant', 'OK, Java.'), ...all];
    const t = composeMerge({ name: 'B' }, more, [more[3]!], LINK).text;
    expect(t).toContain('Original question:\nWhat is DSA?');
    expect(t).toContain('Earlier messages in this branch, for context:\nMe: Use Java.\nAssistant: OK, Java.');
  });

  it('uses the visible text of the user message and keeps markdown, code and tables in answers', () => {
    const md = '| a | b |\n|---|---|\n| 1 | 2 |\n\n```ts\nconst x = 1;\n```';
    const t = composeMerge({ name: 'B' }, [m('1', 'user', 'HIDDEN CONTEXT + ask', { shown: 'ask' }), m('2', 'assistant', 'plain', { md })], [m('1', 'user', 'x'), m('2', 'assistant', 'x')], LINK).text;
    expect(t).toContain('Original question:\nask');
    expect(t).not.toContain('HIDDEN CONTEXT');
    expect(t).toContain(md);
  });

  it('cuts very long answers, says so, and stays under the size limit', () => {
    const big = [m('1', 'user', 'Q'), m('2', 'assistant', 'x'.repeat(200_000))];
    const r = composeMerge({ name: 'B' }, big, big, LINK);
    expect(r.text.length).toBeLessThan(MAX_MERGE_CHARS + 2000);
    expect(r.omitted).toBeGreaterThan(100_000);
    expect(r.text).toContain('characters omitted');
  });

  it('a question without an answer says so', () => {
    const q = [m('1', 'user', 'Q?')];
    expect(composeMerge({ name: 'B' }, q, q, LINK).text).toContain('no answer in the branch yet');
  });
});
