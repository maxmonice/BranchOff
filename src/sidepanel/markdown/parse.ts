/**
 * A small, forgiving Markdown parser (no HTML is ever produced from it; the renderer builds React elements).
 * Supports headings, paragraphs, emphasis, inline code, fenced code, lists (nested), blockquotes, tables,
 * links, rules and TeX math. Unfinished input (a reply still streaming) never throws: an open code fence
 * is shown as code so far, and unclosed emphasis markers stay literal until their partner arrives.
 */

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'math'; v: string }
  | { t: 'br' }
  | { t: 'strong' | 'em' | 'del'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] };

export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'code'; lang: string; v: string; open: boolean }
  | { t: 'quote'; c: Block[] }
  | { t: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { t: 'table'; align: ('left' | 'center' | 'right' | null)[]; head: Inline[][]; rows: Inline[][][] }
  | { t: 'hr' }
  | { t: 'math'; v: string };

const FENCE = /^\s*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const indentOf = (l: string) => l.length - l.trimStart().length;

const splitRow = (l: string): string[] => {
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < l.length; i++) {
    if (l[i] === '\\' && l[i + 1] === '|') { cur += '|'; i++; } else if (l[i] === '|') { cells.push(cur); cur = ''; } else cur += l[i];
  }
  cells.push(cur);
  if (cells[0]!.trim() === '') cells.shift();
  if (cells.length && cells[cells.length - 1]!.trim() === '') cells.pop();
  return cells.map((c) => c.trim());
};

export function parseBlocks(src: string): Block[] {
  return blocks(src.replace(/\r\n?/g, '\n').split('\n'));
}

function startsBlock(l: string): boolean {
  return FENCE.test(l) || HEADING.test(l) || HR.test(l) || /^\s{0,3}>/.test(l) || ITEM.test(l) || /^\s*\$\$/.test(l);
}

function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1]!;
      const body: string[] = [];
      const base = indentOf(line);
      i++;
      let closed = false;
      while (i < lines.length) {
        const l = lines[i]!;
        if (l.trim().startsWith(mark[0]!.repeat(mark.length)) && /^[`~]+\s*$/.test(l.trim())) { closed = true; i++; break; }
        body.push(l.slice(Math.min(base, indentOf(l))));
        i++;
      }
      out.push({ t: 'code', lang: (fence[2] ?? '').toLowerCase(), v: body.join('\n'), open: !closed });
      continue;
    }

    if (/^\s*\$\$/.test(line)) {
      const first = line.trim().slice(2);
      const body: string[] = [];
      i++;
      if (first.endsWith('$$') && first.length >= 2) { out.push({ t: 'math', v: first.slice(0, -2).trim() }); continue; }
      if (first.trim()) body.push(first);
      while (i < lines.length && !lines[i]!.includes('$$')) body.push(lines[i++]!);
      if (i < lines.length) { body.push(lines[i]!.slice(0, lines[i]!.indexOf('$$'))); i++; }
      out.push({ t: 'math', v: body.join('\n').trim() });
      continue;
    }

    const h = HEADING.exec(line);
    if (h) { out.push({ t: 'h', level: h[1]!.length, c: inlines(h[2]!) }); i++; continue; }
    if (HR.test(line)) { out.push({ t: 'hr' }); i++; continue; }

    if (/^\s{0,3}>/.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i]!)) { inner.push(lines[i]!.replace(/^\s{0,3}>\s?/, '')); i++; }
      out.push({ t: 'quote', c: blocks(inner) });
      continue;
    }

    const item = ITEM.exec(line);
    if (item) {
      const base = item[1]!.length;
      const ordered = /\d/.test(item[2]!);
      const start = ordered ? parseInt(item[2]!, 10) : 1;
      const items: Block[][] = [];
      while (i < lines.length) {
        const m = ITEM.exec(lines[i]!);
        if (!m || m[1]!.length !== base) break;
        const width = m[1]!.length + m[2]!.length + 1;
        const body = [m[3]!];
        i++;
        while (i < lines.length) {
          const l = lines[i]!;
          if (!l.trim()) {
            let j = i;
            while (j < lines.length && !lines[j]!.trim()) j++;
            if (j < lines.length && indentOf(lines[j]!) > base) { while (i < j) { body.push(''); i++; } continue; }
            break;
          }
          if (indentOf(l) <= base) break;
          body.push(l.slice(Math.min(indentOf(l), width)));
          i++;
        }
        items.push(blocks(body));
      }
      out.push({ t: 'list', ordered, start, items });
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]!) && lines[i + 1]!.includes('-')) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]!).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && lines[i]!.trim() && lines[i]!.includes('|')) { rows.push(splitRow(lines[i]!).map(inlines)); i++; }
      out.push({ t: 'table', align, head: head.map(inlines), rows });
      continue;
    }

    // Paragraph: runs until a blank line or the start of another block. Single newlines are line breaks.
    const para = [line];
    i++;
    while (i < lines.length && lines[i]!.trim() && !startsBlock(lines[i]!)) para.push(lines[i++]!);
    out.push({ t: 'p', c: inlines(para.map((l) => l.trim()).join('\n')) });
  }
  return out;
}

const SAFE_URL = /^(https?:\/\/|mailto:)/i;
const PUNCT = /[\\`*_{}[\]()#+\-.!~|$<>]/;

/** Inline parser: finds the earliest construct; anything that does not close stays literal text. */
export function inlines(s: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const push = (n: Inline) => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } out.push(n); };
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1]!)) { buf += s[i + 1]; i += 2; continue; }
    if (c === '\n') { push({ t: 'br' }); i++; continue; }
    if (c === '`') {
      const run = /^`+/.exec(s.slice(i))![0];
      const end = s.indexOf(run, i + run.length);
      if (end > i + run.length) { push({ t: 'code', v: s.slice(i + run.length, end).replace(/^ (.*) $/, '$1') }); i = end + run.length; continue; }
      buf += run; i += run.length; continue;
    }
    if (c === '$' && s[i + 1] !== undefined && !/\s|\$/.test(s[i + 1]!)) {
      const end = s.indexOf('$', i + 1);
      if (end > i + 1 && !/\s/.test(s[end - 1]!) && !/\d/.test(s[end + 1] ?? '')) { push({ t: 'math', v: s.slice(i + 1, end) }); i = end + 1; continue; }
    }
    if ((c === '*' || c === '_' || c === '~') && s[i + 1] === c && s[i + 2] !== undefined && !/\s/.test(s[i + 2]!)) {
      const end = s.indexOf(c + c, i + 2);
      if (end > i + 2 && !/\s/.test(s[end - 1]!)) {
        push({ t: c === '~' ? 'del' : 'strong', c: inlines(s.slice(i + 2, end)) });
        i = end + 2; continue;
      }
    }
    if ((c === '*' || c === '_') && s[i + 1] !== undefined && !/\s/.test(s[i + 1]!) && s[i + 1] !== c) {
      // `_` inside a word (snake_case) is not emphasis.
      const intraword = c === '_' && i > 0 && /\w/.test(s[i - 1]!);
      let end = -1;
      for (let k = i + 1; k < s.length; k++) if (s[k] === c && s[k - 1] !== '\\' && !/\s/.test(s[k - 1]!) && !(c === '_' && /\w/.test(s[k + 1] ?? ''))) { end = k; break; }
      if (!intraword && end > i + 1) { push({ t: 'em', c: inlines(s.slice(i + 1, end)) }); i = end + 1; continue; }
    }
    if (c === '[') {
      const m = /^\[((?:[^\]\\]|\\.)*)\]\(\s*(\S+?)(?:\s+"[^"]*")?\s*\)/.exec(s.slice(i));
      if (m) {
        const href = m[2]!.replace(/^<|>$/g, '');
        if (SAFE_URL.test(href)) push({ t: 'link', href, c: inlines(m[1]!) }); else push({ t: 'text', v: m[1]! });
        i += m[0].length; continue;
      }
    }
    if (c === 'h' && /^https?:\/\//i.test(s.slice(i, i + 8))) {
      const m = /^https?:\/\/[^\s<>"'`]+/i.exec(s.slice(i))!;
      const url = m[0].replace(/[.,;:!?)\]}]+$/, '');
      push({ t: 'link', href: url, c: [{ t: 'text', v: url }] });
      i += url.length; continue;
    }
    buf += c; i++;
  }
  if (buf) out.push({ t: 'text', v: buf });
  return out;
}
