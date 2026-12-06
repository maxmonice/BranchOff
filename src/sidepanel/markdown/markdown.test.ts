import { describe, expect, it } from 'vitest';
import { highlight } from './highlight';
import { inlines, parseBlocks } from './parse';

const types = (s: string) => parseBlocks(s).map((b) => b.t);

describe('block parsing', () => {
  it('headings, paragraphs, rules and quotes', () => {
    expect(types('# T\n\ntext\n\n---\n\n> quoted\n> more')).toEqual(['h', 'p', 'hr', 'quote']);
  });
  it('fenced code keeps content and language; an unfinished fence is open code, not a crash', () => {
    const [b] = parseBlocks('```ts\nconst a = 1;\n```');
    expect(b).toMatchObject({ t: 'code', lang: 'ts', v: 'const a = 1;', open: false });
    expect(parseBlocks('```python\nprint(1)')[0]).toMatchObject({ t: 'code', open: true, v: 'print(1)' });
  });
  it('nested and numbered lists', () => {
    const [l] = parseBlocks('1. one\n   - a\n   - b\n2. two');
    expect(l).toMatchObject({ t: 'list', ordered: true });
    if (l?.t !== 'list') throw new Error();
    expect(l.items).toHaveLength(2);
    expect(l.items[0]!.map((x) => x.t)).toEqual(['p', 'list']);
  });
  it('a list item can contain a code block', () => {
    const [l] = parseBlocks('- run:\n  ```sh\n  npm test\n  ```');
    if (l?.t !== 'list') throw new Error();
    expect(l.items[0]!.map((x) => x.t)).toEqual(['p', 'code']);
  });
  it('tables need their separator row; a half-streamed header is just text', () => {
    const [t] = parseBlocks('| a | b |\n|:--|--:|\n| 1 | 2 |');
    expect(t).toMatchObject({ t: 'table', align: ['left', 'right'] });
    expect(types('| a | b |')).toEqual(['p']);
  });
  it('display math and single newlines as line breaks', () => {
    expect(parseBlocks('$$\nx^2\n$$')[0]).toEqual({ t: 'math', v: 'x^2' });
    expect(inlines('a\nb').map((n) => n.t)).toEqual(['text', 'br', 'text']);
  });
});

describe('inline parsing', () => {
  it('emphasis, code, links', () => {
    expect(inlines('**b** *i* `c` [x](https://a.co)').map((n) => n.t)).toEqual(['strong', 'text', 'em', 'text', 'code', 'text', 'link']);
  });
  it('unclosed markers stay literal while streaming', () => {
    expect(inlines('half **bold')).toEqual([{ t: 'text', v: 'half **bold' }]);
    expect(inlines('open `code')).toEqual([{ t: 'text', v: 'open `code' }]);
  });
  it('snake_case and currency are not emphasis or math', () => {
    expect(inlines('use my_var_name and $5 or $6')).toEqual([{ t: 'text', v: 'use my_var_name and $5 or $6' }]);
  });
  it('only http(s) and mailto links are clickable; bare URLs link without trailing punctuation', () => {
    expect(inlines('[x](javascript:alert)')).toEqual([{ t: 'text', v: 'x' }]);
    expect(inlines('see https://a.co/x.')[1]).toMatchObject({ t: 'link', href: 'https://a.co/x' });
  });
  it('backslash escapes (used by the page converter)', () => {
    expect(inlines(String.raw`\*not\*`)).toEqual([{ t: 'text', v: '*not*' }]);
  });
});

describe('highlighter', () => {
  it('tokenises comments, strings, numbers, keywords and calls', () => {
    const kinds = highlight('const x = foo(1, "a"); // hi', 'ts').filter((t) => t.k).map((t) => t.k);
    expect(kinds).toEqual(['k', 'f', 'n', 's', 'c']);
  });
  it('uses # comments for python and leaves plain text alone', () => {
    expect(highlight('# note', 'python')[0]).toMatchObject({ k: 'c' });
    expect(highlight('anything', 'text')).toEqual([{ k: null, v: 'anything' }]);
  });
  it('is lossless', () => {
    const src = 'if (a) { return "x\n"; } /* c */';
    expect(highlight(src, 'js').map((t) => t.v).join('')).toBe(src);
  });
});
