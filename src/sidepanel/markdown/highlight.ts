/**
 * Tiny tonal syntax highlighter: comments, strings, numbers and keywords. It is deliberately monochrome
 * (tone, weight and italics, no hues) to stay inside BranchOff's black-and-white identity, and deliberately
 * generic: one tokenizer with per-language comment syntax instead of a grammar per language.
 */

export type TokenKind = 'c' | 's' | 'n' | 'k' | 'f' | null;
export interface Token { k: TokenKind; v: string }

const HASH = new Set(['python', 'py', 'bash', 'sh', 'shell', 'zsh', 'yaml', 'yml', 'ruby', 'rb', 'toml', 'ini', 'dockerfile', 'r', 'powershell', 'ps1', 'perl', 'makefile', 'conf']);
const DASH = new Set(['sql', 'lua', 'haskell', 'hs']);
const MARKUP = new Set(['html', 'xml', 'svg', 'vue']);
const PLAIN = new Set(['text', 'txt', 'plaintext', 'plain', 'output', 'log', 'diff', 'markdown', 'md', '']);

const KEYWORDS = new Set((
  'abstract as async await break case catch class const continue def default defer del delete do elif else enum except export extends ' +
  'false final finally fn for from func function go if implements import in instanceof interface is lambda let match mod module new nil none null ' +
  'of or and not package pass private protected pub public raise readonly return select self static struct super switch this throw trait true try ' +
  'type typeof undefined union unsafe use using val var void while with yield select insert update from where join group order by limit create table ' +
  'echo fi then done esac'
).split(' '));

const LANG_ALIAS: Record<string, string> = { js: 'javascript', ts: 'typescript', py: 'python', sh: 'bash', shell: 'bash', zsh: 'bash', yml: 'yaml', ps1: 'powershell', rb: 'ruby', md: 'markdown', txt: 'text', plaintext: 'text' };
export const labelOf = (lang: string) => LANG_ALIAS[lang] ?? lang;

export function highlight(code: string, lang: string): Token[] {
  if (PLAIN.has(lang) || code.length > 20_000) return [{ k: null, v: code }];
  const comment = HASH.has(lang) ? '#[^\\n]*' : DASH.has(lang) ? '--[^\\n]*' : MARKUP.has(lang) ? '<!--[\\s\\S]*?(?:-->|$)' : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$)';
  const re = new RegExp(
    `(${comment})|("(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?|\`(?:[^\`\\\\]|\\\\.)*\`?)|(\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b|\\b0x[\\da-fA-F]+\\b)|([A-Za-z_$][\\w$]*)(\\s*\\()?`,
    'g',
  );
  const out: Token[] = [];
  let last = 0;
  const add = (k: TokenKind, v: string) => { if (v) out.push({ k, v }); };
  for (let m = re.exec(code); m; m = re.exec(code)) {
    add(null, code.slice(last, m.index));
    if (m[1] !== undefined) add('c', m[1]);
    else if (m[2] !== undefined) add('s', m[2]);
    else if (m[3] !== undefined) add('n', m[3]);
    else if (KEYWORDS.has(m[4]!.toLowerCase()) && !m[5]) add('k', m[4]!);
    else if (m[5]) { add('f', m[4]!); add(null, m[5]); }
    else add(null, m[4]!);
    last = m.index + m[0].length;
  }
  add(null, code.slice(last));
  return out;
}
