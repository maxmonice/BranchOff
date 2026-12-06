import type { Message } from '../types/domain';

/**
 * Builds the message that recreates a branch exchange in the original ChatGPT conversation.
 *
 * ChatGPT cannot open a BranchOff link (a branch only exists in this browser's extension storage; cloud branch
 * sync is not built), so the link is a reference for the person, and the question, the answer and the earlier
 * context are always included in the text itself. That makes the message work with no access to the link.
 */

export const MAX_MERGE_CHARS = 60_000;
const CONTEXT_MESSAGES = 6;
const CONTEXT_CHARS = 1200;
const ORIGIN_CHARS = 400;
const MIN_ANSWER = 2000;

type Msg = Pick<Message, 'id' | 'role' | 'text' | 'shown' | 'md'>;

/** Address that opens this branch in BranchOff on the machine where the extension is installed. */
export const branchLink = (extensionId: string, branchId: string) => `chrome-extension://${extensionId}/sidepanel.html#branch=${branchId}`;

export interface MergeResult {
  text: string;
  /** Question/answer pairs included. */
  exchanges: number;
  /** Characters cut from long answers to stay within ChatGPT's message size. */
  omitted: number;
}

const questionOf = (m: Msg) => (m.shown ?? m.text).trim();
const answerOf = (m: Msg) => (m.md ?? m.text).trim();
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

export function composeMerge(
  branch: { name: string; anchor?: { selectedText?: string } },
  all: Msg[],
  selected: Msg[],
  link: string,
): MergeResult {
  const chosen = new Set(selected.map((m) => m.id));
  const ordered = all.filter((m) => chosen.has(m.id));
  if (ordered.length === 0) return { text: '', exchanges: 0, omitted: 0 };

  // Group into question + answers. An answer picked without its question brings that question along.
  const groups: { q: Msg | null; a: Msg[] }[] = [];
  for (const m of ordered) {
    if (m.role === 'user') { groups.push({ q: m, a: [] }); continue; }
    const last = groups[groups.length - 1];
    if (last) { last.a.push(m); continue; }
    const before = all.slice(0, all.indexOf(m)).reverse().find((x) => x.role === 'user') ?? null;
    groups.push({ q: before, a: [m] });
  }

  // Earlier messages the first question depended on.
  const firstQ = groups[0]!.q ?? ordered[0]!;
  const at = all.indexOf(firstQ);
  const earlier = all.slice(Math.max(0, at - CONTEXT_MESSAGES), Math.max(0, at)).filter((m) => !chosen.has(m.id));

  const plural = groups.length > 1;
  const head = [
    link,
    '',
    `Please use the BranchOff conversation below as context. Reproduce the response to ${plural ? 'each of the following questions' : 'the following question'} as closely as possible, preserving its original structure, explanations, examples, and formatting.`,
    '(You cannot open the link above, so the relevant part of that conversation is included here.)',
  ];
  const origin = branch.anchor?.selectedText?.trim();
  if (origin) head.push('', `This branch started from this passage of the conversation: “${clip(origin.replace(/\s+/g, ' '), ORIGIN_CHARS)}”`);
  if (earlier.length) {
    head.push('', 'Earlier messages in this branch, for context:');
    for (const m of earlier) head.push(`${m.role === 'user' ? 'Me' : 'Assistant'}: ${clip(answerOf(m), CONTEXT_CHARS)}`);
  }

  const label = (w: string, i: number) => (plural ? `${w} ${i + 1}` : w);
  const fixed = head.join('\n').length + groups.reduce((n, g, i) => n + label('Original question', i).length + (g.q ? questionOf(g.q).length : 0) + 80, 0);
  const answers = groups.reduce((n, g) => n + g.a.length, 0);
  const budget = Math.max(MIN_ANSWER, Math.floor((MAX_MERGE_CHARS - fixed) / Math.max(1, answers)));
  let omitted = 0;

  const body = groups.map((g, i) => {
    const parts: string[] = [];
    if (g.q) parts.push(`${label('Original question', i)}:`, questionOf(g.q));
    if (g.a.length === 0) parts.push('', '(This question has no answer in the branch yet.)');
    for (const a of g.a) {
      let t = answerOf(a);
      if (t.length > budget) { omitted += t.length - budget; t = `${t.slice(0, budget).trimEnd()}\n\n[… ${t.length - budget} characters omitted to fit ChatGPT’s message limit]`; }
      parts.push('', `${label('Original answer', i)} (from BranchOff branch “${branch.name}”):`, t);
    }
    return parts.join('\n');
  });

  return { text: [...head, '', ...body.flatMap((b, i) => (i ? ['', b] : [b]))].join('\n'), exchanges: groups.length, omitted };
}
