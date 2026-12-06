import { describe, expect, it } from 'vitest';
import { emptyState } from '../storage/schema';
import { createBranch } from './branches';
import { ChatError, applySnapshot, markIdle, mergeSnapshot, sanitizeSnapshot, setChatState, startChat } from './chat';
import { composeSeed } from './seed';
import type { Message } from '../types/domain';

let n = 0;
const id = () => `id${++n}`;
const synced = (role: 'user' | 'assistant', text: string): Message => ({ id: id(), role, text, createdAt: 1, synced: true });
const note = (text: string): Message => ({ id: id(), role: 'user', text, createdAt: 1 });
const U = (text: string) => ({ role: 'user' as const, text });
const A = (text: string) => ({ role: 'assistant' as const, text });
const texts = (ms: Message[]) => ms.map((m) => m.text);

describe('mergeSnapshot', () => {
  it('adds messages from an empty branch, in page order', () => {
    const r = mergeSnapshot([], [U('q1'), A('a1')], 5, id);
    expect(texts(r.messages)).toEqual(['q1', 'a1']);
    expect(r.messages.every((m) => m.synced)).toBe(true);
    expect(r.added).toBe(2);
  });

  it('is idempotent: syncing the same page twice (refresh, revisit) adds nothing', () => {
    const first = mergeSnapshot([], [U('q1'), A('a1'), U('q2')], 5, id).messages;
    const second = mergeSnapshot(first, [U('q1'), A('a1'), U('q2')], 6, id);
    expect(second.added).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.messages).toEqual(first);
  });

  it('ignores whitespace differences when matching', () => {
    const base = [synced('assistant', 'Hello   there\n world')];
    expect(mergeSnapshot(base, [A('Hello there world')], 5, id).added).toBe(0);
  });

  it('appends only the new messages on a later sync', () => {
    const base = mergeSnapshot([], [U('q1'), A('a1')], 5, id).messages;
    const r = mergeSnapshot(base, [U('q1'), A('a1'), U('q2'), A('a2')], 6, id);
    expect(texts(r.messages)).toEqual(['q1', 'a1', 'q2', 'a2']);
    expect(r.added).toBe(2);
  });

  it('keeps repeated identical messages as separate, in order', () => {
    const r = mergeSnapshot([], [U('ok'), A('fine'), U('ok')], 5, id);
    expect(texts(r.messages)).toEqual(['ok', 'fine', 'ok']);
    const again = mergeSnapshot(r.messages, [U('ok'), A('fine'), U('ok')], 6, id);
    expect(again.added).toBe(0);
  });

  it('treats a longer last assistant reply as the same message finishing (streaming)', () => {
    const base = [synced('user', 'q'), synced('assistant', 'Per-seat pricing')];
    const r = mergeSnapshot(base, [U('q'), A('Per-seat pricing aligns cost with value.')], 6, id);
    expect(r.added).toBe(0);
    expect(r.updated).toBe(1);
    expect(r.messages[1]!.text).toBe('Per-seat pricing aligns cost with value.');
    expect(r.messages[1]!.id).toBe(base[1]!.id);
  });

  it('never removes stored messages missing from a partial snapshot', () => {
    const base = mergeSnapshot([], [U('q1'), A('a1'), U('q2'), A('a2')], 5, id).messages;
    const r = mergeSnapshot(base, [U('q2'), A('a2')], 6, id);
    expect(texts(r.messages)).toEqual(['q1', 'a1', 'q2', 'a2']);
    expect(r.added).toBe(0);
  });

  it('inserts older messages that load later before the ones already stored', () => {
    const base = mergeSnapshot([], [U('q2'), A('a2')], 5, id).messages;
    const r = mergeSnapshot(base, [U('q1'), A('a1'), U('q2'), A('a2')], 6, id);
    expect(texts(r.messages)).toEqual(['q1', 'a1', 'q2', 'a2']);
  });

  it('leaves notes typed in BranchOff untouched and does not match them', () => {
    const base = [note('my note')];
    const r = mergeSnapshot(base, [U('my note'), A('reply')], 6, id);
    expect(texts(r.messages)).toEqual(['my note', 'my note', 'reply']);
    expect(r.messages[0]).toBe(base[0]);
  });
});

describe('sanitizeSnapshot', () => {
  it('drops malformed and empty entries and trims text', () => {
    expect(sanitizeSnapshot([{ role: 'user', text: ' hi ' }, { role: 'system', text: 'x' }, null, { role: 'assistant', text: '  ' }, { role: 'assistant', text: 'ok' }])).toEqual([U('hi'), A('ok')]);
  });
  it('rejects non-arrays', () => {
    expect(sanitizeSnapshot('x')).toBeNull();
    expect(sanitizeSnapshot(undefined)).toBeNull();
  });
});

describe('branch isolation', () => {
  const MAIN = 'https://chatgpt.com/c/main';
  const mk = (s: ReturnType<typeof emptyState>, bid: string) =>
    createBranch(s, { id: bid, now: 1, name: bid, anchor: { conversationUrl: MAIN, selectedText: 'x', context: [] }, parentBranchId: null });

  it('merges into the bound branch only and records the conversation url', () => {
    let s = startChat(mk(mk(emptyState(), 'A'), 'B'), 'A', 2);
    const r = applySnapshot(s, 'A', 'https://chatgpt.com/c/side-a?x=1', [U('q'), A('a')], 3, id);
    s = r.state;
    expect(s.branches.A!.messages).toHaveLength(2);
    expect(s.branches.B!.messages).toHaveLength(0);
    expect(s.branches.A!.chat).toMatchObject({ url: 'https://chatgpt.com/c/side-a', state: 'synced', lastSyncAt: 3 });
  });

  it('refuses a snapshot from a different conversation than the branch chat', () => {
    let s = startChat(mk(emptyState(), 'A'), 'A', 2);
    s = applySnapshot(s, 'A', 'https://chatgpt.com/c/side-a', [U('q')], 3, id).state;
    expect(() => applySnapshot(s, 'A', 'https://chatgpt.com/c/elsewhere', [U('z')], 4, id)).toThrow(ChatError);
  });

  it('refuses a conversation already owned by another branch, and the main conversation', () => {
    let s = startChat(startChat(mk(mk(emptyState(), 'A'), 'B'), 'A', 2), 'B', 2);
    s = applySnapshot(s, 'A', 'https://chatgpt.com/c/side-a', [U('q')], 3, id).state;
    expect(() => applySnapshot(s, 'B', 'https://chatgpt.com/c/side-a', [U('q')], 4, id)).toThrow(ChatError);
    expect(() => applySnapshot(s, 'B', MAIN, [U('q')], 4, id)).toThrow(ChatError);
  });

  it('rejects pages that are not conversations (new-chat home)', () => {
    const s = startChat(mk(emptyState(), 'A'), 'A', 2);
    expect(() => applySnapshot(s, 'A', 'https://chatgpt.com/', [U('q')], 3, id)).toThrow(ChatError);
  });
});

describe('sync state', () => {
  it('sets attention with a reason and keeps stored messages', () => {
    let s = startChat(createBranch(emptyState(), { id: 'A', now: 1, name: 'A', anchor: { conversationUrl: 'https://chatgpt.com/c/m', selectedText: '', context: [] }, parentBranchId: null }), 'A', 2);
    s = setChatState(s, 'A', 'attention', 'layout changed', 3);
    expect(s.branches.A!.chat).toMatchObject({ state: 'attention', reason: 'layout changed' });
  });
  it('markIdle only affects live states and can target one branch', () => {
    let s = createBranch(emptyState(), { id: 'A', now: 1, name: 'A', anchor: { conversationUrl: 'https://chatgpt.com/c/m', selectedText: '', context: [] }, parentBranchId: null });
    s = startChat(s, 'A', 2);
    expect(markIdle(s).branches.A!.chat!.state).toBe('idle');
    s = setChatState(s, 'A', 'attention', 'x', 3);
    expect(markIdle(s).branches.A!.chat!.state).toBe('attention');
  });
});

describe('composeSeed', () => {
  it('includes the excerpt and context and warns that the side chat lacks the full conversation', () => {
    const t = composeSeed({ name: 'Pricing', anchor: { conversationUrl: 'u', selectedText: 'line1\nline2', context: [{ id: '1', role: 'user', text: 'q', createdAt: 1 }] } });
    expect(t).toContain('> line1\n> line2');
    expect(t).toContain('Me: q');
    expect(t).toContain('not the whole original conversation');
    expect(t.endsWith('just reply "Ready".')).toBe(true);
  });
  it('omits empty sections', () => {
    const t = composeSeed({ name: 'N', anchor: { conversationUrl: 'u', selectedText: ' ', context: [] } });
    expect(t).not.toContain('Excerpt');
    expect(t).not.toContain('Recent messages');
  });
});

describe('display markdown on captured replies', () => {
  const msg = (over: object) => ({ id: 'a', role: 'assistant' as const, text: 'Hello world', createdAt: 1, synced: true as const, ...over });
  it('new replies keep md; matching still uses plain text; md is backfilled on an old message', () => {
    const created = mergeSnapshot([], [{ role: 'assistant', text: 'Hello world', md: '**Hello** world' }], 1, () => 'n');
    expect(created.messages[0]).toMatchObject({ text: 'Hello world', md: '**Hello** world' });
    const backfilled = mergeSnapshot([msg({})], [{ role: 'assistant', text: 'Hello world', md: '**Hello** world' }], 2, () => 'x');
    expect(backfilled.messages).toHaveLength(1);
    expect(backfilled.messages[0]!.md).toBe('**Hello** world');
    expect(backfilled.updated).toBe(1);
  });
  it('an unchanged snapshot reports no update; sanitizing drops md on user messages and keeps it bounded', () => {
    const same = mergeSnapshot([msg({ md: 'x' })], [{ role: 'assistant', text: 'Hello world', md: 'x' }], 2, () => 'x');
    expect(same.updated).toBe(0);
    const clean = sanitizeSnapshot([{ role: 'user', text: 'hi', md: '# no' }, { role: 'assistant', text: 'yo', md: '  # yes ' }]);
    expect(clean).toEqual([{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'yo', md: '# yes' }]);
  });
});
