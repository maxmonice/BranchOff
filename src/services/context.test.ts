import { describe, expect, it } from 'vitest';
import { MAX_CONTEXT_MESSAGES, MAX_MESSAGE_CHARS, contextUpTo, sanitizeDraft } from './context';

const msgs = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), text: `m${i}` }));

describe('contextUpTo', () => {
  it('returns the selected message and its predecessors, oldest first', () => {
    expect(contextUpTo(msgs, 8).map((m) => m.text)).toEqual(['m3', 'm4', 'm5', 'm6', 'm7', 'm8'].slice(-MAX_CONTEXT_MESSAGES));
  });
  it('handles the start of the conversation and bad indexes', () => {
    expect(contextUpTo(msgs, 1).map((m) => m.text)).toEqual(['m0', 'm1']);
    expect(contextUpTo(msgs, -1)).toEqual([]);
    expect(contextUpTo(msgs, 99)).toEqual([]);
  });
  it('clips long messages and drops empty ones', () => {
    const out = contextUpTo([{ role: 'user', text: '  ' }, { role: 'user', text: 'x'.repeat(MAX_MESSAGE_CHARS + 50) }], 1);
    expect(out).toHaveLength(1);
    expect(out[0]!.text).toHaveLength(MAX_MESSAGE_CHARS);
  });
});

describe('sanitizeDraft', () => {
  const ok = { conversationUrl: 'https://chatgpt.com/c/abc?x=1', selectedText: ' hi ', context: [{ role: 'user', text: 'q' }] };

  it('accepts a valid draft and normalises it', () => {
    expect(sanitizeDraft(ok)).toEqual({ conversationUrl: 'https://chatgpt.com/c/abc', selectedText: 'hi', context: [{ role: 'user', text: 'q' }] });
  });
  it('rejects non-ChatGPT URLs, empty selections and malformed input', () => {
    expect(sanitizeDraft({ ...ok, conversationUrl: 'https://evil.example/c/abc' })).toBeNull();
    expect(sanitizeDraft({ ...ok, selectedText: '   ' })).toBeNull();
    expect(sanitizeDraft({ ...ok, context: 'nope' })).toBeNull();
    expect(sanitizeDraft(null)).toBeNull();
    expect(sanitizeDraft('x')).toBeNull();
  });
  it('drops malformed context entries instead of failing', () => {
    const d = sanitizeDraft({ ...ok, context: [{ role: 'system', text: 'a' }, null, { role: 'assistant', text: 'b' }] });
    expect(d?.context).toEqual([{ role: 'assistant', text: 'b' }]);
  });
});
