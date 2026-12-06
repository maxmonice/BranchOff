/**
 * Turns a rendered ChatGPT message back into Markdown so the side panel can show headings, lists, code and tables.
 * Display only: matching and de-duplication keep using the plain text. Reads the DOM, never changes it.
 */

const SKIP = new Set(['BUTTON', 'SVG', 'STYLE', 'SCRIPT', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT']);
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'TABLE', 'HR', 'SECTION', 'ARTICLE', 'LI']);

const esc = (t: string) => t.replace(/[\\*_`[\]~$<]/g, (c) => '\\' + c);
const tex = (el: Element) => el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();

function inlineRun(nodes: Iterable<Node>): string {
  let out = '';
  for (const n of nodes) out += inline(n);
  return out;
}

/** Bold/italic markers must hug the text, so surrounding spaces move outside them. */
const wrap = (inner: string, mark: string) => {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!;
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : inner;
};

function inline(n: Node): string {
  if (n.nodeType === 3) return esc((n.textContent ?? '').replace(/\s+/g, ' '));
  if (!(n instanceof Element) || SKIP.has(n.tagName.toUpperCase())) return '';
  const tag = n.tagName.toUpperCase();
  if (n.classList.contains('katex')) { const t = tex(n); return t ? `$${t}$` : esc(n.textContent ?? ''); }
  if (n.getAttribute('aria-hidden') === 'true' && n.closest('.katex')) return '';
  const kids = () => inlineRun(n.childNodes);
  switch (tag) {
    case 'BR': return '\n';
    case 'STRONG': case 'B': return wrap(kids(), '**');
    case 'EM': case 'I': return wrap(kids(), '*');
    case 'DEL': case 'S': return wrap(kids(), '~~');
    case 'CODE': {
      const t = n.textContent ?? '';
      const fence = t.includes('`') ? '``' : '`';
      return t ? `${fence}${t}${fence}` : '';
    }
    case 'A': {
      const href = n.getAttribute('href') ?? '';
      const label = kids().trim();
      return label && /^(https?:|mailto:)/i.test(href) ? `[${label}](${href.replace(/\)/g, '%29')})` : label;
    }
    case 'IMG': return esc(n.getAttribute('alt') ?? '');
    default: return kids();
  }
}

function paragraph(text: string): string {
  const t = text.replace(/[ \t]+\n/g, '\n').trim();
  // A paragraph that happens to start like Markdown syntax must stay a paragraph.
  return t.replace(/^(#{1,6}\s|[-+]\s|\*\s|\d+[.)]\s|>|(-{3,}|={3,})\s*$)/, (m) => '\\' + m);
}

function codeBlock(pre: Element): string {
  const code = pre.querySelector('code') ?? pre;
  const body = (code.textContent ?? '').replace(/\n$/, '');
  let lang = /language-([\w+#.-]+)/.exec(code.className)?.[1] ?? '';
  if (!lang) {
    // ChatGPT shows the language in a small header above the code.
    const head = pre.querySelector('div span, div')?.textContent?.trim() ?? '';
    if (/^[A-Za-z][\w+#.-]{0,20}$/.test(head) && head.toLowerCase() !== 'copy code') lang = head.toLowerCase();
  }
  const fence = '`'.repeat(Math.max(3, ...[...body.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return `${fence}${lang}\n${body}\n${fence}`;
}

function table(t: Element): string {
  const rows = [...t.querySelectorAll('tr')].map((tr) =>
    [...tr.children].map((c) => inlineRun(c.childNodes).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim()));
  if (!rows.length) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [line(rows[0]!), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
}

function list(el: Element): string {
  const ordered = el.tagName.toUpperCase() === 'OL';
  let n = Number(el.getAttribute('start') ?? 1) || 1;
  return [...el.children]
    .filter((li) => li.tagName.toUpperCase() === 'LI')
    .map((li) => {
      const marker = ordered ? `${n++}. ` : '- ';
      const parts = blocks(li);
      if (!parts.length) return marker.trimEnd();
      const pad = ' '.repeat(marker.length);
      const [first, ...rest] = parts;
      const body = [first, ...rest].join('\n').split('\n');
      return marker + body.map((l, i) => (i === 0 || !l ? l : pad + l)).join('\n');
    })
    .join('\n');
}

/** Block-level children of `el` as Markdown blocks (consecutive inline nodes form one paragraph). */
function blocks(el: Element): string[] {
  const out: string[] = [];
  let run: Node[] = [];
  const flush = () => {
    const t = paragraph(inlineRun(run));
    if (t) out.push(t);
    run = [];
  };
  for (const n of el.childNodes) {
    if (!(n instanceof Element)) { run.push(n); continue; }
    const tag = n.tagName.toUpperCase();
    if (SKIP.has(tag)) continue;
    if (n.classList.contains('katex-display')) { flush(); const t = tex(n); if (t) out.push(`$$\n${t}\n$$`); continue; }
    if (!BLOCK.has(tag)) { run.push(n); continue; }
    flush();
    if (/^H[1-6]$/.test(tag)) { const t = inlineRun(n.childNodes).trim(); if (t) out.push(`${'#'.repeat(Number(tag[1]))} ${t}`); }
    else if (tag === 'UL' || tag === 'OL') out.push(list(n));
    else if (tag === 'PRE') out.push(codeBlock(n));
    else if (tag === 'TABLE') out.push(table(n));
    else if (tag === 'HR') out.push('---');
    else if (tag === 'BLOCKQUOTE') out.push(blocks(n).join('\n\n').split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'));
    else if (tag === 'P' || (!n.querySelector([...BLOCK].map((b) => b.toLowerCase()).join(',')) && !n.querySelector('.katex-display'))) {
      const t = paragraph(inlineRun(n.childNodes));
      if (t) out.push(t);
    } else out.push(...blocks(n));
  }
  flush();
  return out.filter(Boolean);
}

export function toMarkdown(el: Element): string {
  return blocks(el).join('\n\n').trim();
}
