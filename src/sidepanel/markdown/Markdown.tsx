import { memo, useMemo, useRef, useState, type ReactNode } from 'react';
import { highlight, labelOf } from './highlight';
import { parseBlocks, type Block, type Inline } from './parse';

const renderInline = (nodes: Inline[]): ReactNode[] =>
  nodes.map((n, i) => {
    switch (n.t) {
      case 'text': return n.v;
      case 'br': return <br key={i} />;
      case 'code': return <code key={i} className="ic">{n.v}</code>;
      case 'math': return <span key={i} className="math" title="TeX source">{n.v}</span>;
      case 'strong': return <strong key={i}>{renderInline(n.c)}</strong>;
      case 'em': return <em key={i}>{renderInline(n.c)}</em>;
      case 'del': return <del key={i}>{renderInline(n.c)}</del>;
      case 'link': return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer">{renderInline(n.c)}</a>;
    }
  });

/** Code block: language label and Copy button on a header row, horizontally scrollable highlighted body. */
function CodeBlock({ lang, value, open }: { lang: string; value: string; open: boolean }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const tokens = useMemo(() => highlight(value, lang), [value, lang]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); } catch {
      // Clipboard API can be blocked in some panels: fall back to a temporary selection.
      const ta = document.createElement('textarea');
      ta.value = value; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { document.execCommand('copy'); } finally { ta.remove(); }
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <figure className="code" data-open={open || undefined}>
      <figcaption>
        <span className="code__lang">{labelOf(lang) || 'code'}</span>
        <button type="button" className="code__copy" onClick={() => void copy()} aria-label={copied ? 'Copied' : 'Copy code'} data-done={copied || undefined}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      <pre tabIndex={0}><code>{tokens.map((t, i) => (t.k ? <span key={i} className={`tk tk-${t.k}`}>{t.v}</span> : t.v))}</code></pre>
    </figure>
  );
}

function renderBlock(b: Block, key: number): ReactNode {
  switch (b.t) {
    case 'p': return <p key={key}>{renderInline(b.c)}</p>;
    case 'h': { const H = `h${Math.min(6, b.level + 1)}` as 'h2'; return <H key={key} className={`h h${b.level}`}>{renderInline(b.c)}</H>; }
    case 'hr': return <hr key={key} />;
    case 'math': return <div key={key} className="math math--block" title="TeX source">{b.v}</div>;
    case 'quote': return <blockquote key={key}>{b.c.map(renderBlock)}</blockquote>;
    case 'code': return <CodeBlock key={key} lang={b.lang} value={b.v} open={b.open} />;
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul';
      return <L key={key} {...(b.ordered && b.start !== 1 ? { start: b.start } : {})}>{b.items.map((it, i) => <li key={i}>{it.map(renderBlock)}</li>)}</L>;
    }
    case 'table':
      return (
        <div key={key} className="table-wrap" role="region" aria-label="Table" tabIndex={0}>
          <table>
            <thead><tr>{b.head.map((c, i) => <th key={i} style={b.align[i] ? { textAlign: b.align[i]! } : undefined}>{renderInline(c)}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, ri) => <tr key={ri}>{b.head.map((_, i) => <td key={i} style={b.align[i] ? { textAlign: b.align[i]! } : undefined}>{renderInline(r[i] ?? [])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
  }
}

/** Renders assistant Markdown. Pure React elements: no HTML injection is possible. `streaming` adds a trailing caret. */
export const Markdown = memo(function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  return <div className={`prose${streaming ? ' prose--streaming' : ''}`}>{blocks.map(renderBlock)}</div>;
});
